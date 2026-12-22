# User guide

How to run a game, play one, and look after the shared word list. To install the app, see the
[README](../README.md#installation).

- [Start a gameday](#start-a-gameday)
- [Invite players](#invite-players)
- [Join](#join)
- [Play](#play)
- [Leaderboard and feed](#leaderboard-and-feed)
- [Suggest a word](#suggest-a-word)
- [Run the game as host](#run-the-game-as-host)
- [Manage the word pool as admin](#manage-the-word-pool-as-admin)

## Start a gameday

Everyone can start a gameday. There are no accounts. Open the home page and press **Start a gameday**.
Whoever starts it is the host, and it stays open for 24 hours unless the host ends it earlier.

<img src="images/start.jpg" alt="Home page with the Start a gameday button" width="380">

Cards are filled from the shared word pool. To use your own words instead, open **Use your own words**
and enter 24 to 200 different words or phrases, one per line, each at most 40 characters. Duplicates count
once, also when only capitals or spacing differ. They apply to this gameday only and are not reviewed.

## Invite players

The host page shows a link, a QR code and a 4-digit code. Players need the link (or QR code) and the
code. Send the code separately from the link, so that a forwarded link alone doesn't let people in.

<img src="images/share.jpg" alt="Host page with the share link, join code and QR code" width="380">

A gameday takes at most 200 players. The app is designed for the Cloudflare free plan, which has daily
limits, so keep the group reasonable; see
[the budget estimate](../README.md#free-plan-budget-estimate).

## Join

Open the link, enter the code, and pick a nickname of 1 to 20 characters. Every nickname in a gameday
is unique, and everyone in the gameday can see it.

<img src="images/nickname.jpg" alt="Nickname page" width="380">

You then get a personal link. Save it: if your browser forgets you, it is the only way back to your card.
Don't share it, because anyone who has it can play as you.

## Play

Tap a word when you hear it. Tap it again to undo. The centre square is free, and every player has a
different card. A full row, column or diagonal is bingo.

<img src="images/card.jpg" alt="Bingo card with four words marked" width="700">

The time of your first bingo is kept, even if you undo a word afterwards.

## Leaderboard and feed

The **Leaderboard** tab shows the ranking, with bingo times and the number of marked words, and a feed of
who tapped what. It refreshes about every 30 seconds, and less often when nothing has happened for a while.

<img src="images/leaderboard.jpg" alt="Leaderboard and feed after a bingo" width="700">

## Suggest a word

Missing a buzzword? Send it from the **Suggest** tab (at most 40 characters). An admin reviews it first.
Approved words appear in new gamedays, not in the one you are playing.

<img src="images/suggest.jpg" alt="Suggest a word form" width="700">

## Run the game as host

From the host page you can:

| Action | What it does |
| --- | --- |
| **Open the projector screen** | A big-screen view with QR code, code, leaderboard and the latest words. If a call is being recorded, press **Hide code** before you share your screen, and again after every reload: the code is visible each time the page loads. |
| **New join code** | Replaces the code. People who entered the old code but have no nickname yet must enter the new one. This also unlocks a gameday that was locked after too many wrong codes. It doesn't shorten the wait for a player who is told to try again in 10 minutes. |
| **Remove** (next to a player) | Takes a player out of the game. They no longer see the game or its results. They can rejoin with the code under a new nickname, so also press **New join code** to keep someone out. |
| **End game now** | Ends the game for everyone. This can't be undone. |
| **Host recovery link** | Gets you back to the host page if your browser forgets you. Keep it private: it gives full host control. |

When the game is over, the host and the remaining players can open the results: the final ranking, the most-heard
buzzword and a timeline.

## Manage the word pool as admin

Go to `/admin` on your installation. No page links to it. Sign in with the `ADMIN_TOKEN` that was set
during [installation](../README.md#installation).

<img src="images/admin-sign-in.jpg" alt="Admin sign-in page" width="600">

New suggestions wait under **pending**, with the nickname of whoever sent them. Select one or more words
and choose **Approve**, **Reject** or **Delete**. To fix a typo, edit the word and press **Save**.

<img src="images/admin-pending.jpg" alt="A pending suggestion in the word pool" width="600">

**approved** lists every word that new gamedays draw from. Keep at least 24 approved words, because a card
needs that many. Changes don't affect gamedays that have already started.

<img src="images/admin-approved.jpg" alt="Approved words in the word pool" width="450">

A rejected word stays on record, so suggesting it again has no effect. A deleted word can be suggested
again.

You stay signed in for 12 hours. Sign out when you are done on a shared computer. The nickname next to a
suggestion is erased after 30 days.
