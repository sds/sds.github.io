---
title: "Here be dragons: using JavaScript to store JSON in a Postgres database"
description: "Farcaster is a decentralized social network. This post discusses an issue that any team using JavaScript to store Unicode data in Postgres must be aware of in order to avoid strange errors."
published: "2025-11-11T22:50:01+00:00"
source: "https://paragraph.com/@sds.eth/here-be-dragons-using-javascript-to-store-json-in-a-postgres-database"
image: "/images/paragraph/here-be-dragons-using-javascript-to-store-json-in-a-postgres-database.jpg"
---
<p>It was an otherwise normal day until we started seeing errors like the following on our Postgres database:</p>

<blockquote><p>Unsupported Unicode escape sequence<br/>Unicode high surrogate must not follow a high surrogate<br/>Unicode low surrogate must follow a high surrogate</p></blockquote>

<p>We hadn't recently deployed any relevant changes and this was only affecting the display of some posts but not others. Why were we suddenly seeing unsupported escape sequences, and what exactly were these "surrogate" pairs, and why now?</p>

<h2>Unicode: a quick refresher</h2>

<p>As discussed in an <a href="/writing/endianness-and-string-encoding.html">earlier post</a>, strings can be represented with different encodings. Since JSON is serialized as a Unicode string (one of UTF-8, UTF-16, or UTF-32<a href="https://datatracker.ietf.org/doc/html/rfc7159#section-8.1">†</a>) there are multiple ways to represent the same Unicode character in a JSON string. Consider the following two literal strings:</p>

<pre><code>"✓"</code></pre>

<pre><code>"\\u2713"</code></pre>

<p>If you parse each of these in JavaScript, they'll evaluate to the same JSON value:</p>

<pre><code>&gt; unicodeChar = "✓"
'✓'
&gt; escapedChar = "\\u2713"
'\\u2713'
&gt; fromUnicode = JSON.parse(`"${unicodeChar}"`)
'✓'
&gt; fromEscapeSequence = JSON.parse(`"${escapedChar}"`);
'✓'
&gt; fromUnicode === fromEscapeSequence
true
&gt; unicodeChar === escapedChar
false</code></pre>

<p>What's the big deal? The problem is that the <strong>JSON parser doesn't check that a Unicode escape sequence is valid</strong>. As long as the escape sequence is <code>\u</code> followed by 4 hexadecimal digits, it will accept it, but that doesn't mean it actually represents a valid Unicode string.</p>

<p>For example, the dragon 🐉 can be represented in UTF-16 with the surrogate pair <code>\ud83d\udc09</code>. The first 16-bit code unit <code>\ud83d</code> is the <em>high</em> surrogate (from the range U+D800–U+DBFF), and the second <code>\udc09</code> is the <em>low</em> surrogate (from the range U+DC00–U+DFFF). Mix them up and you have an invalid pair, which can lead to surprising behavior.</p>

<h2>JavaScript vs Postgres:  UTF-16 vs UTF-8</h2>

<p>In JavaScript, an invalid surrogate pair is gracefully ignored and the underlying byte representation is preserved—no error is thrown:</p>

<pre><code>&gt; JSON.parse('"\\ud83d\\udc09"') // Valid surrogate pair
'🐉'
&gt; JSON.parse('"\\udc09\\ud83d"') // Invalid surrogate pair
'\udc09\ud83d'</code></pre>

<p>But in Postgres, its behavior depends on whether you use the <code>json</code> or <code>jsonb</code> type:</p>

<pre><code>postgres=&gt; select '"\ud83d\udc09"'::jsonb; -- Valid surrogate pair
 jsonb
-------
 "🐉"
(1 row)

postgres=&gt; select '"\udc09\ud83d"'::jsonb; -- Invalid surrogate pair disallowed with jsonb
ERROR:  invalid input syntax for type json
LINE 1: select '"\udc09\ud83d"'::jsonb;
               ^
DETAIL:  Unicode low surrogate must follow a high surrogate.
CONTEXT:  JSON data, line 1: "\udc09..."

postgres=&gt; select '"\udc09\ud83d"'::json; -- Invalid surrogate pair allowed with json
      json
----------------
 "\udc09\ud83d"
(1 row)</code></pre>

<p>Since Postgres stores all strings by default as UTF-8 and explicitly <em>doesn't support</em> UTF-16, it needs all surrogate pairs to be valid if it wants to be able to represent the actual JSON value (rather than raw bytes). This becomes a problem any time you try to access/index/manipulate the JSON value using Postgres, since this require the values to be <code>jsonb</code>. </p>

<p>Postgres does <a href="https://www.postgresql.org/docs/17/datatype-json.html#DATATYPE-JSON">document</a> this behavior:</p>

<blockquote><p>RFC 7159 permits JSON strings to contain Unicode escape sequences denoted by <code>\u</code><strong><em>XXXX</em></strong>. In the input function for the <code>json</code> type, Unicode escapes are allowed regardless of the database encoding, and are checked only for syntactic correctness (that is, that four hex digits follow <code>\u</code>). However, the input function for <code>jsonb</code> is stricter: it disallows Unicode escapes for characters that cannot be represented in the database encoding. The <code>jsonb</code> type also rejects <code>\u0000</code> (because that cannot be represented in PostgreSQL's <code>text</code> type)...</p></blockquote>

<p>The key takeaway is that you can have a string value with invalid surrogate pairs in JavaScript (UTF-16) which can successfully be saved to a <code>json</code> column in your Postgres database, only to at some point in the future lead to a failure if you manipulate that JSON in any way (i.e. cast it to <code>jsonb</code>).</p>

<aside class="callout"><p>Whether to use <code>json</code> or <code>jsonb</code> is highly dependent on your workload—there's no single right answer. A quick rule of thumb is that <code>json</code> saves on storage but isn't easily indexable, whereas <code>jsonb</code> is more efficient to index or otherwise manipulate.</p></aside>

<h2>Detecting and handling invalid Unicode sequences </h2>

<p>Any situation involving invalid Unicode sequences involves one of two approaches:</p>

<ul><li><p>Prevent the invalid input from ever entering your system (raise an error as early as possible)</p></li><li><p>Modify/repair the invalid input before ingesting into your system (remove the invalid data upon detection)</p></li></ul>

<p>In our case, since the JSON in question was data returned by a third-party API that we didn't control, we simply wanted to gracefully ignore the problematic record(s), but still have a copy of the data for posterity and debugging purposes.</p>

<p>To that end, we opted to continue storing the data as <code>json</code> since we weren't accessing any particular values from this data or searching for records with JSON matching certain criteria. We then added our own helper function that allowed us to quickly filter out problematic records in situations where we needed only valid Unicode sequences:</p>

<pre><code>CREATE OR REPLACE FUNCTION valid_json_string(input anyelement)
  RETURNS bool
  LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL RESTRICTED AS
$func$
BEGIN
   RETURN input::jsonb IS NOT NULL;
EXCEPTION
  WHEN SQLSTATE '22P02' THEN  -- invalid_text_representation
  RETURN false;
END
$func$;</code></pre>

<p>This can then be used on any value that can be casted to <code>jsonb</code> (e.g. <code>text</code>, <code>json</code>):</p>

<pre><code>SELECT * FROM my_table WHERE valid_json_string(data)</code></pre>

<p>You can add a <a href="https://www.postgresql.org/docs/current/indexes-expressional.html#INDEXES-EXPRESSIONAL">functional index</a> so that you do not need to recalculate validity every time you run the query:</p>

<pre><code>CREATE INDEX my_table_valid_json_string_data ON my_table (valid_json_string(data));</code></pre>

<h2>Takeaways</h2>

<ul><li><p>Different programming languages have different ways of handling invalid Unicode sequences.</p></li><li><p>When using JavaScript to write JSON data to a database like Postgres, care must be taken to either avoid storing invalid data, or to track invalid data and omit/mutate when necessary.</p></li><li><p>Invalid sequences can unexpectedly appear if you ever ingest data from a third-party you don't control, especially JSON data given it allows invalid surrogate pairs to exist in the string itself, or if you are truncating data at an arbitrary number of bytes.</p></li></ul>

<br/>
