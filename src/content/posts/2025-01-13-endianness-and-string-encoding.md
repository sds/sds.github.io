---
title: "Endianness and string encoding in Farcaster"
description: "Farcaster is a decentralized social network. This post discusses why we opted to only support little-endian systems and UTF8-encoded strings at the protocol level."
published: "2025-01-13T15:53:46+00:00"
source: "https://paragraph.com/@sds.eth/endianness-and-string-encoding"
image: "/images/paragraph/endianness-and-string-encoding.webp"
---
<aside class="callout"><p><a href="https://www.farcaster.xyz/">Farcaster</a> is a decentralized social network. This post discusses why we opted to only support little-endian systems and UTF8-encoded strings at the protocol level. We originally made these decisions in early 2022, but are publishing it now (early 2025) for posterity.</p></aside>

<p><a href="https://en.wikipedia.org/wiki/Endianness">Endianness</a> refers to how bits/bytes are arranged in memory. Some quick definitions to get us on the same page:</p>

<ul><li><p><a href="https://en.wikipedia.org/wiki/Word_(computer_architecture)"><strong>Word</strong></a>: Unit of data. For 64-bit systems, a word is 8 bytes (8 bits/byte x 8 bytes = 64 bits)</p></li><li><p><strong>Big-endian (BE)</strong>: The most significant byte (i.e. the leftmost byte if written in binary notation left to right) of a <em>word</em> occupies the lowest memory address.</p></li><li><p><strong>Little-endian (LE)</strong>: The least significant byte (i.e. the rightmost byte if written in binary notation left to right) of a <em>word</em> occupies the lowest memory address.</p></li></ul>

<figure><img alt="" loading="lazy" src="/images/paragraph/af30f43c251a9774d9f678afb4f1e8a2.png"/><figcaption><em>Source: </em><a href="https://hackaday.com/2020/08/04/dont-let-endianness-flip-you-around/"><em>https://hackaday.com/2020/08/04/dont-let-endianness-flip-you-around/</em></a></figcaption></figure>

<p>Each CPU architecture decides which kind of endianness it uses. Some (like ARM) even allow bi-endianness in their instruction set.</p>

<h2>Why it matters</h2>

<p>Most of the time, the endianness of the underlying CPU architecture doesn’t matter because it is abstracted away from you. When you write code comparing two numbers, it will be compiled into the relevant instructions performing the comparison without you needing to tell it the endianness of the numbers represented. </p>

<p>However, some algorithms—like those used for hashing—need to inspect exact bits and perform comparisons/bit shifting based on that, especially for performance reasons. In cases like these, the data you pass in to the algorithm (the message bytes you want to hash) must be in a format where you’re consistently getting the result you expect.</p>

<p>Generally speaking, little-endian is preferable because it's <a href="https://softwareengineering.stackexchange.com/a/95573">trivial to cast</a> between different data types since the least significant byte is always at the same starting memory address—this is partially why most computers in the world use it today.</p>

<h2>JavaScript Endianness</h2>

<aside class="callout"><p><strong>TL;DR:</strong> Always use JavaScript's <code>Uint8Array</code> to represent a sequence of bytes. JS always uses the endianness of the underlying CPU architecture, which is little-endian for the vast majority of the world.</p></aside>

<p>Generally you don’t need to worry about endianness in JS. However, any time you are manipulating raw bytes (which is the case with most crypto signatures and hashes) care is required.</p>

<p>JavaScript exposes abstractions for dealing with raw byte arrays. In increasing level of abstraction:</p>

<ul><li><p><a href="https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/ArrayBuffer">ArrayBuffer</a>: array of raw bytes (length is the number of bytes).</p></li><li><p><a href="https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/TypedArray">TypedArray</a>: a view of an <code>ArrayBuffer</code>, where each element is the same size and type. The most common you’re likely to interact with is <code>Uint8Array</code> i.e. each element is an unsigned 8-bit integer. Note that the Node.js <code>Buffer</code> type is treated like <code>Uint8Array</code> in most contexts, but <code>Uint8Array</code> should be used if writing code that may run in a browser, since browsers don’t support <code>Buffer</code>.</p></li><li><p><a href="https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/DataView">DataView</a>: a different view of an <code>ArrayBuffer</code>, but unlike <code>TypedArray</code> allows you to write arbitrary values/types at arbitrary locations in the buffer.</p></li></ul>

<p>See <a href="https://hacks.mozilla.org/2017/01/typedarray-or-dataview-understanding-byte-order/">this article</a> for a deeper dive into these abstractions. Generally you’ll want to use <code>Uint8Array</code> unless you have some specific need to operate at a lower level.</p>

<p>Note that <code>DataView</code> allows you to specify whether the underlying bytes are stored as little-endian or big-endian, but <strong>will default to using big-endian</strong>. <code>TypedArray</code> will use the native endianness of the system.</p>

<p>At the time we were considering big- vs little-endian, the cryptographic libraries we used (like <a href="https://paulmillr.com/">Paul Miller</a>'s great work in <a href="https://github.com/paulmillr/noble-hashes">@noble/hashes</a>) <a href="https://github.com/paulmillr/noble-hashes/blob/71df3aa627144efe4a71d3341748f3c7d482ec25/src/utils.ts#L23-L26">explicitly require the system is running on little-endian</a>, and will fail to start if that precondition is not met. Since the first versions of Farcaster Hubs were written in TypeScript running on Node.js, this nudged us towards requiring little-endian.</p>

<h2>String encoding: UTF-8 vs UTF-16</h2>

<p>Strings can be encoded multiple ways, the most common of which is <a href="https://en.wikipedia.org/wiki/UTF-8">UTF-8</a>. The primary reason UTF-8 became so popular is that it efficiently represents Latin characters (i.e. English and many other European languages) since each of those characters can be represented with a single byte.</p>

<p>UTF-8 is less desirable if you are writing in a non-Latin alphabet. In those languages, UTF-16 allows for a more efficient representation of most characters—for example, the Chinese character 你 ("you") is 3 bytes in UTF-8, but only 2 bytes in UTF-16.</p>

<pre><code>&gt; char = '\u4f60'
'你'
&gt; char.length // Returns the number of code units, NOT bytes!
1
&gt; Buffer.from(char, 'utf16le').length // Returns number of bytes to represent as UTF-16
2
&gt; Buffer.from(char, 'utf8').length // Returns number of bytes to represent as UTF-8
3</code></pre>

<p>JavaScript <a href="https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String#utf-16_characters_unicode_code_points_and_grapheme_clusters">represents all strings as UTF-16</a>. If you are storing strings and want them in UTF-8 encoding, you'll need to convert them:</p>

<pre><code>&gt; encoder = new TextEncoder()
{ encoding: 'utf-8' }
&gt; encoder.encode(char);
Uint8Array(3) [ 228, 189, 160 ] // 3 bytes</code></pre>

<p>For Farcaster, the reality is that English is the modern day <a href="https://en.wikipedia.org/wiki/Lingua_franca">lingua franca</a> and is the most spoken language on the protocol today, so we save a significant amount of space by using UTF-8 to store text, but this comes at a cost of reducing storage efficiency for non-Latin character languages.</p>

<p>UTF-8 is also the representation for <a href="https://protobuf.dev/programming-guides/encoding/">strings in Protocol Buffers</a>, which the <a href="https://github.com/farcasterxyz/protocol/blob/main/docs/SPECIFICATION.md#2-message-specifications">Farcaster protocol</a> uses to represent messages on the network, providing another reason to prefer UTF-8.</p>

<h2>Takeaways</h2>

<p>The Farcaster protocol:</p>

<ul><li><p>Uses little-endian encoding due to its prolific use today and because some core libraries used by the original Node.js-based hubs only supported little-endian architectures.</p></li><li><p>Uses UTF-8 to store strings since it saves storage space for the majority-written languages on the network, and integrates well with protocol buffers which use UTF-8 to represent strings.</p></li></ul>
