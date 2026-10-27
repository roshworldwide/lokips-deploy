# Drops product contract

Lokips blue `#1565F0`. Pink `#E23B8A`. Ink `#122033`. Silver ring `#A8B2BF`. Stage `#0C1424`.

## Home

Title is **Drops**, blue, top left. No extra tab bar.

Tray, left to right:

1. Your drop, only after the signed-in user has posted. Ring blue until they watch it, then silver. A new post turns it blue again.
2. Events the user created, same ring rule.
3. Plus, labelled + Drop. Opens the composer with no event.
4. New event circle. Opens create event.
5. Drop in event. Opens the event list.

Under the tray: “drop your moments”.

People: first 8 circles, then More. More reveals the rest. Less collapses. Unseen people stay in front of seen people. No sample users.

Event drops: every live event, blue or silver ring, name, and “N drops”. Tap opens the viewer.

## Viewer

Full screen. Progress segments. Tap right next, tap left previous, swipe down to close, swipe sideways between people.

Header swaps every 2 seconds: relative time, then `by @handle`. The handle opens that person’s Lokips profile.

Reply field sits on the bottom. Heart, field “Reply to {author name}”, send. The reply is to the person who posted the drop, never the event name.

Focus lifts the whole drop so the field sits on the keyboard. One motion. The timer pauses. Keyboard dismiss resumes the timer from the same point. The draft stays only while this drop is open. The next drop, even from the same person, starts empty.

Own drop: no heart, no reply. Menu can delete it. Likes and views come from the API only. Do not invent them. If the account is private, only followers can reply.

## Events

Create: name, cover (camera roll or a chosen frame, tick fully visible on the selected thumb), period 12 / 18 / 24 / 36 / 48 hours, location. The location field stays above the keyboard. Success mark closes itself after 2 seconds and can be closed with X.

Search list title: Drop in event. Placeholder: “search for events name or location”. Pill field, blue circle with a white right arrow. Suggestions while typing. After a search, “N results for {query}”. The cross clears the text, opens the keyboard, and keeps the current results until the next search. Rows use the same blue or silver ring. Tap opens the event’s drops.

Inside an event with drops: same viewer. Top right Drop in opens the composer for this event, not the search list. Owner sees a menu that can delete the event.

Inside an event with no drops: blue plus in a circle, “No drops for {event}. Be the first to drop.” The plus opens the composer for this event.

A drop posted into an event is stored on the event and also on Your drops. On Your drops it shows a pink Event drop chip, the cover, and the name. Tap opens the event.

The author of a drop inside an event cannot like or reply to their own drop. They can delete it from the menu. Other people reply to that author.

## Composer

One button, centred: Drop it. Inside an event: Drop in event. No private drop.

Tools: text, music (disabled until the track API exists), stickers, mention, more (disable reply). No emoji tool.

Text and stickers: drag to move, two fingers to scale and rotate. No blue resize dots. While a finger is down and the item has moved, a cross sits at the bottom right. Drag the item onto it and release to delete it.

Video longer than 59 seconds is split into 59 second drops. Reject files over 200 MB.

Uploading shows a top banner with the preview and a bar, on any screen.

## API shapes

Person: id, name, handle, avatar URL, segments, unseen.
Segment: id, photo or video URL, start, end, postedAt, author id, name, handle, optional event id, mine flag.
Event: id, name, cover URL, location, hours, createdAt, owner id, segments, unseen.
Reply: id, segment id, author name, text, time.
Like and view counts are integers from the server, only for the signed-in user’s own drops.
