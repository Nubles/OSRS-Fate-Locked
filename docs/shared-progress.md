# Shared progress for the Fate Locked Discord

A player can choose to show a summary of their run in the Fate Locked Discord.
The bot's `/progress` command then shows their mode, area or chunk count,
quests, diary tasks, Combat Achievements and last few unlocks. The summary also
carries the run's start date and, when the run has one, its linked OSRS account
name (`account`, at most 32 characters). The quest
count leaves miniquests out, as the Quest Cape does, so the Quest Cape role
comes with the last quest.

It is off until the player turns it on, in **Discord notifications → Fate
Locked Discord**. The save, history, sync code and backup never leave the
browser: only the summary in `utils/progressSnapshot.ts` is sent.

## Linking

The browser associates sharing permission with the run that granted it.
Importing another run stops updates to the old link and queues its removal.
An older link with no run ID keeps its last summary and waits for a decision
in Discord settings. The player can resume updates for this run using the
same link, share with Discord only, or stop sharing.

1. The player presses **Share and get a link code**. The browser makes a
   random id and write token for the run (kept in per-profile localStorage,
   outside GameState), publishes the summary, and asks the relay for a
   one-time code.
2. The player types `/link <code>` in the Discord within ten minutes. The bot
   hands the code to the relay, which records that Discord user's link to the
   run and forgets the code.
3. `ProgressShareDriver` republishes when progress changes: changes settle
   for a minute and publishes are at least 3 minutes apart, since each is a
   KV write; a run of unlocks goes out, and into the feed, together. An
   unchanged summary is not sent again, and the relay doesn't store one it
   already holds (after a reload): it answers `{ updatedAt, unchanged: true }`
   with no KV write and nothing for the bot, unless the stored summary is
   30 days old, so a shared run doesn't expire. Only the tab that owns the
   save publishes (a held tab's progress is older), and it reads the stored
   record when it publishes, so Stop sharing or Public: off in another tab of
   the profile holds there too. A held tab's settings change is saved and
   published by the owner tab.

## Unlock feed and roles

When a linked run publishes, the relay tells the bot: it POSTs
`{discordId, snapshot, newUnlocks, updatedAt}` to `DISCORD_EVENTS_URL` with
the `PROGRESS_BOT_SECRET` as a Bearer token, after answering the browser.
`newUnlocks` are the `recent` entries newer than the previous summary's, so
the first publish after sharing starts never posts a backlog. The bot posts
them in `#live-unlocks` and keeps the player's mode and milestone roles in
step with the run. The feed is limited because the summary is
self-reported: unlocks dated in the future, a publish that gains more than
10 areas or chunks at once, and anything past 10 posting publishes an hour
are not posted (the publish itself still succeeds). Milestone roles
(Wayfarer to Fate Unbound, Quest Cape) go only to members who hold Verified
Runner, unless the bot's `DISCORD_SELF_REPORTED_MILESTONES` is set; the mode
role still follows the run. To find the Discord user, the relay keeps `ld:<run id>`
beside each `l:<discordId>` link; links made before it existed gain it the
next time the bot reads them. With `DISCORD_EVENTS_URL` unset, nothing is
sent.

**Turning off the public log** saves a private summary without the public
flag or map. The browser retries sending that summary across profile switches,
reconnections and reloads. Until the relay accepts it, settings warns that
the old link may still work. A later visibility change supersedes the retry.

**Stop sharing** pauses uploads and saves a pending removal on this browser.
The browser can finish removal while another profile is open, even after
the original profile is deleted. Settings shows when the relay confirms removal
and the expiry of the run's reservation. Until then the last summary may
still be available. Locations that previously read the summary can take a
minute or more to see the change as Workers KV propagates it.

For a confirmed stop of a shared run, the same browser can resume with the
same run id and Discord connection for 180 days. Discord's `/progress`
shows no summary in the meantime. An unrefreshed active summary expires
after 90 days. A stop for an unclaimed id has nothing to reserve.

### Ownership

The first publish claims the run's id for its write token. The relay keeps
only a SHA-256 hash of the token: in the summary's metadata and in a separate
owner record, `own:p:<id>`, which lasts 180 days after its last refresh. Like
a RuneLite code's owner record ([online-relay.md](online-relay.md)), it is
refreshed at most once a week by a publish that stores a summary or a link
code. Stop sharing replaces the summary at `p:<id>` with JSON `null` in
one KV write, retaining the token hash and claim time in metadata.
This reservation expires 180 days after removal. A repeated delete confirms
the same expiry. If the write fails the relay returns 503 and the tracker
keeps its request pending. So another token can't take
the id after Stop sharing or after the summary expires, which matters because
a public Adventurer's Log shows the id to anyone with the link. A summary
stored before owner records existed gets one on its owner's next publish.

A Discord link never passes to a new owner. When a write claims an id nobody
holds (both records gone), the relay first removes the link its `ld:<id>`
names. It also records the claim's time with the run, and each new link
records when it was made, so an older link the relay can't find from the run
(a second Discord account linked to it, or a link made before `ld:` existed)
is never served or told about the new owner's run: the bot's next read of
such a link answers `404 {linked: false}` and forgets it.

If the relay refuses this browser's own id (`403`), another token holds it, so
the browser moves the run to a new id and token once and says so: the
Adventurer's Log link changes and Discord needs linking again.

## Adventurer's Log

In the same window, **Adventurer's Log → Public** makes the run's summary a
public page at `#/log/<run id>` (`components/AdventurersLog.tsx`). Turning it
on turns sharing on too, and publishes straight away. A public summary adds
`public: true` and `map`: the land chunks the run owns, one bit per cell of
the tracker's 48 x 34 chunk grid (`utils/chunkMapBits.ts`), row by row from
the north-west corner, low bit first, in base64. The page shows the linked
account name as its title and heading, with the mode, start date, counts, last
few unlocks and map. Anyone with the link can read the whole summary, account
name included, through `GET /p/<id>`; a private summary and a missing one both answer
`404`, so a private run can't be found by guessing. Turning it off republishes
without the flag, and **Stop sharing** deletes the summary, page and all. When
the relay asks the switch to wait (one summary a minute), the driver sends the
change within a few minutes and the toast says it is on its way, not done.

## Clan feed

The OSRS layout's chatbox has a **Clan** tab (Settings → Clan broadcasts, on
by default) showing the newest posts in `#live-unlocks`. The tracker asks the
relay's `GET /clan`; the relay asks the bot's `/api/clan-feed` on the origin
of `DISCORD_EVENTS_URL`, with the bot's secret, and passes on only each post's
shown name, mode, unlocks and time (`workers/fate-relay/clan.js`). The bot
reads the posts back from the channel, so nothing is stored anywhere new and
no KV write is made. The names are the ones the feed already shows in the
Discord.
The bot reads the channel's last 50 messages and keeps the newest 30 feed
posts (`src/clan.ts`), so a post leaves the Clan tab only when newer ones push
it out or it is deleted in Discord; `/unlink` stops new posts and removes none.
The sharing text in Settings > Discord tells the player this before they link
(pinned in `components/DiscordSettingsModal.consent.test.ts`).

## Relay API

```text
Browser POST   /p/<id>            publish the summary (Bearer write token; 8 KiB; once a minute)
Browser DELETE /p/<id>            delete it (Bearer write token)
Anyone  GET    /p/<id>            a public Adventurer's Log: {snapshot, updatedAt}, else 404
Anyone  GET    /clan              the clan feed: {entries: [{name, mode?, items, more?, at}]}
Browser POST   /p/<id>/link-code  a one-time code, valid ten minutes (needs a published summary)
Bot     POST   /l/<discordId>     {code}: link that Discord user to the code's run
Bot     GET    /l/<discordId>     {linked, snapshot, updatedAt}, or 404 {linked:false}
Bot     DELETE /l/<discordId>     forget the link
```

The first publish claims an id; the relay keeps only a SHA-256 hash of its
write token (see "Ownership" above). A run id that isn't 16 bytes in base64url, or a Discord id that
isn't a snowflake, is answered `400` before the relay looks anything up. The
browser's publishes, deletes and link codes count toward the relay's per-IP
write limit, and a new run or link code toward its claim limit; the bot's
`/l/` requests are not limited (see "Abuse limits" in
[online-relay.md](online-relay.md)). Public progress reads use
`Cache-Control: no-store`. The clan feed may be cached for a minute
(`Cache-Control: public, max-age=60`, and `caches.default` on a custom domain; on workers.dev the
edge cache does nothing, so `/clan` also keeps its last answer in the Worker's memory for a minute). Apart from a public Adventurer's Log, summaries are served only to the bot,
which authenticates with the `PROGRESS_BOT_SECRET` Worker secret (the bot holds
the same value as `FATE_RELAY_BOT_SECRET`). With the secret unset, every `/l/`
request is refused. The relay keeps only the fields that
`workers/fate-relay/progress.js::validProgressSnapshot` accepts, so a field
added to the summary must be added there too; `utils/progressSnapshot.test.ts`
checks that the relay accepts what the app builds.

## Setup

```sh
cd workers/fate-relay
wrangler secret put PROGRESS_BOT_SECRET   # 32+ random characters
wrangler secret put DISCORD_EVENTS_URL    # https://<bot origin>/api/progress-events
wrangler deploy
```

Then set `FATE_RELAY_URL` and `FATE_RELAY_BOT_SECRET` on the Discord bot's
Vercel project and register its commands.

Summaries are self-reported, like everything else in the browser. They show
progress; Verified Runner remains the only mark that a run was checked, which
is why new milestone roles wait for it. Members keep milestone roles they
already hold.
