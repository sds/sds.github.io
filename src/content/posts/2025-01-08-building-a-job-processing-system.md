---
title: "So you want to build a job processing system?"
description: "We're building Farcaster, a decentralized social network. This post discusses the job system we now use to power Warpcast, the most popular client in the Farcaster ecosystem."
published: "2025-01-08T16:03:44+00:00"
source: "https://paragraph.com/@sds.eth/building-a-job-processing-system"
image: "/images/paragraph/building-a-job-processing-system.jpg"
---
<aside class="callout"><p>We're building <a href="https://www.farcaster.xyz/">Farcaster</a>, a decentralized social network. This post discusses the job system we now use to power <a href="https://warpcast.com/">Warpcast</a>, the most popular client in the Farcaster ecosystem.</p></aside>

<p>We migrated from <a href="https://contribsys.com/faktory/">Faktory Enterprise</a> to our own background job processing system in August 2024. Our two primary motivations were:</p>

<ul><li><p>Faktory was beginning to exhibit instability resulting in brief periods of downtime at the loads we were subjecting it to.</p></li><li><p>As a <a href="https://en.wikipedia.org/wiki/Single_point_of_failure">single point of failure</a>, any issue would have a user-visible impact (delayed feeds, etc.), and Faktory <a href="https://github.com/contribsys/faktory/issues/485#issuecomment-2302328570">cannot (yet) run in a highly available configuration</a>.</p></li></ul>

<figure><img alt="" loading="lazy" src="/images/paragraph/88feee625ef27f24a6143279c34e197d.png"/><figcaption>Our Faktory dashboard right before decommission. Over 9 billion jobs processed!</figcaption></figure>

<p>Faktory had served us incredibly well since our adoption of it in January 2022. We're grateful to <a href="https://www.mikeperham.com/">Mike Perham</a> who has been pioneering this space since the launch of <a href="https://sidekiq.org/">Sidekiq</a> in 2012. We highly recommend you use a tool like Faktory before building your own job system.</p>

<p>With that said, suppose you've come to the conclusion that you need to build your own job processing solution. The rest of this post discusses factors we considered and lessons learned along the way.</p>

<h2>Alternatives Considered</h2>

<p>Before making this decision, we surveyed the background job system landscape circa H1 2024. Available options fell into roughly three categories:</p>

<ul><li><p><strong>SaaS providers</strong>: AWS SQS, Google Cloud Tasks, Cloudflare Worker Queues, etc.<br/><em>Rejected because we wanted to minimize vendor lock-in.</em></p></li><li><p><strong>Ready-to-go open source frameworks</strong>: BullMQ, Celery, etc.<br/><em>Almost went with BullMQ, but ultimately rejected because it requires </em><a href="https://docs.bullmq.io/bull/patterns/redis-cluster"><em>different queue names per shard</em></a><em> rather than transparently managing shards on your behalf. Maintaining your own sharding system doesn't seem like the right level of abstraction to provide for a job processing framework.</em></p></li><li><p><strong>Build your own framework</strong> on top of open source tools such as Redis, RabbitMQ, Kafka, etc.</p></li></ul>

<p>We opted to build our own solution with Node.js on top of Redis because we felt it would give us the most control going forward and provide the greatest flexibility, and it would integrate tightly with our existing TypeScript codebase. We also were able to use very mature libraries like <a href="https://github.com/redis/ioredis">ioredis</a> for interacting with Redis via Node.js.</p>

<h2>Features</h2>

<p>At a high level, our new system supports all the Faktory features that we made heavy use of:</p>

<ul><li><p>Delayed jobs (schedule a job to start at a specific time)</p></li><li><p>Periodic jobs defined via cron syntax</p></li><li><p>Per-job retry configuration logic</p></li><li><p>Dead letter queue </p></li><li><p>Queue throttling / rate-limiting</p></li><li><p>Job uniqueness enforcement</p></li><li><p>Job expiration</p></li><li><p>Job execution timeouts</p></li></ul>

<p>We also added support for a few features specific to our use case:</p>

<ul><li><p>Replayable/skippable queues: fast forward or rewind a queue to a specific point in time and re-process or skip jobs as needed</p></li><li><p>Per queue dead letter queues: Faktory had a global DLQ, which could sometimes make it difficult to sift through and clean up dead jobs if you didn't want to clear the whole DLQ.</p></li><li><p>Detailed metrics not available in Faktory Enterprise (e.g. segfaults, OOMKills, etc.)</p></li></ul>

<p>All of these features were implemented using a combination of built-in Redis data structures including:</p>

<table><tbody><tr><th><p><strong>Data structure</strong></p></th><th><p><strong>Features</strong></p></th></tr><tr><td><p><a href="https://redis.io/docs/latest/develop/data-types/sorted-sets/">Sorted sets</a></p></td><td><p>Delayed jobs, job uniqueness enforcement, dead letter queues, distributed semaphore</p></td></tr><tr><td><p><a href="https://redis.io/docs/latest/develop/data-types/streams/">Streams</a></p></td><td><p>Replayable/skippable queues</p></td></tr><tr><td><p><a href="https://redis.io/docs/latest/develop/data-types/hashes/">Hashes</a></p></td><td><p>Job metadata</p></td></tr></tbody></table>

<p>These features ultimately powered a job system where each job had the following possible state transitions:</p>

<figure><img alt="" loading="lazy" src="/images/paragraph/7cbb55c83d766c822b0ea6d9b918ecff.png"/><figcaption>Possible states for any given job</figcaption></figure>

<p>The difference between <em>retries exhausted</em> and <em>dead</em> is that dead jobs are saved for potential debugging and re-enqueuing (resurrection). <strong>The vast majority of exhausted/dead jobs don’t need to be preserved</strong>, so the default is to simply delete the job when its retries have exhausted. This is a key difference between Faktory and the new system—Faktory always kept a dead job unless the number of retries was set explicitly to 0.</p>

<h2>Worth it?</h2>

<p>Our current job system is fundamentally different from Faktory in that it allows for horizontal scaling and is highly available in cases of single node failures. While you could run multiple Faktory servers and partition your job queues among them, this is painful to manage and you still suffer from any one of those Faktory servers being a SPOF for their respective queues. Our current system handles all of this for us transparently, and we've resized our cluster multiple times as the size of our workload has increased.</p>

<figure><img alt="" loading="lazy" src="/images/paragraph/e7c74e19bf32e319fd81076a41d7aaf9.png"/><figcaption>A subset of metrics we track in the new job system</figcaption></figure>

<p>Where we previously would have to limit the number of concurrent jobs we processed with the system, now we can continue to scale out our cluster to support larger workloads by simply increasing the number of shards in our Redis Cluster: a simple button click in the AWS console. This was not possible with Faktory since it didn't support clustered Redis.</p>

<p>In short—for our specific use cases and what we needed from our job framework—the effort was worth it. That being said, we learned plenty during the course of implementation.</p>

<h2>Lessons Learned</h2>

<p><a href="https://github.com/swarthy/redis-semaphore/commits/master/"><strong>redis-semaphore</strong></a><strong> requires independent/standalone Redis servers, not a Redis Cluster</strong><br/>One of the most important tools we needed was a distributed semaphore to limit concurrent access for features like queue throttling. <code>redis-semaphore</code> is an excellent library that has a variety of working implementations, but we spent a long time debugging a strange issue only to realize that the Redlock algorithm it implements requires <em>independent</em> nodes, which is captured in <a href="https://github.com/swarthy/redis-semaphore/commit/019b15c7e5e40c48e36a381af1dfd27150d169d9">this comment</a>. Once we switched from running 3 Redis nodes in clustered mode to 3 standalone Redis servers for our distributed semaphore, our mysterious race conditions were resolved.</p>

<p><strong>Pipelining commands in Redis is a necessity if you want to increase throughput</strong><br/>Our earlier implementations did not use <a href="https://redis.io/docs/latest/develop/use/pipelining/">pipelining</a> so that we could get a working implementation quickly. However, even with sub-millisecond latency between our workers and the Redis cluster, the round-trip time executing each command serially rather than running commands in a pipeline (batch) quickly becomes noticeable at high volume. Fortunately the <code>ioredis</code> library has an <a href="https://github.com/redis/ioredis?tab=readme-ov-file#pipelining">ergonomic pattern</a> for expressing pipelines that we made heavy use of.</p>

<p><strong>Weighted round robin queueing is a simple way to avoid queue starvation</strong><br/>Faktory's queueing system made it possible for you to express queue weights such that one queue would starve other queues. For example, you could have two queues, <code>priority</code> and <code>default</code>, and if you have one worker it will always pull from the <code>priority</code> queue before the <code>default</code> queue. With weighted round robin queuing, each queue is assigned a weight such that you'll never fully starve any other queue—you'll just end up pulling jobs from queues with higher weights more often than lower weight queues, but you are guaranteed to eventually process jobs from lower weight queues.</p>

<p><strong>Redis Streams are incredibly powerful, but require significant up-front thought</strong><br/>Redis gives you a high degree of control over how to process a stream of events. With that said, you need to think about what kind of delivery semantics you want to implement (<em>at least once</em>, <em>at most once</em>, etc.) so that you aren't surprised during exceptional scenarios (such as a segfault or OOMKill) which can lead to lost/stuck jobs. Account for failure at every step, and you won't be surprised.</p>
