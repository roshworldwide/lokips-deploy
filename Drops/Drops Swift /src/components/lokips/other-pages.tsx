import { BookOpen, Boxes, ChevronLeft, Lock, Search } from "lucide-react";
import { Avatar } from "@/components/lokips/avatar";
import { FOLLOWERS, PEOPLE, formatAgoMs } from "@/lib/drops/model";
import { useDrops } from "@/lib/drops/store";
import { cn } from "@/lib/cn";

export function HomePage({ onOpen }: { onOpen: (id: string) => void }) {
  return (
    <div>
      <h1 className="sr-only">Home</h1>
      <ul>
        {PEOPLE.map((person) => (
          <li key={person.id} className="border-b border-line">
            <article className="flex gap-3 px-4 py-4">
              <button
                type="button"
                className="press shrink-0"
                onClick={() => onOpen(person.id)}
                aria-label={`Open ${person.name}'s drop`}
              >
                <Avatar src={person.avatar} name={person.name} className="size-11 rounded-full" />
              </button>
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <p className="truncate text-sm font-semibold text-ink">{person.name}</p>
                  <p className="shrink-0 text-xs text-faint">{formatAgoMs(person.agoMs)}</p>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-ink">{person.line}</p>
              </div>
            </article>
          </li>
        ))}
      </ul>
    </div>
  );
}

const TOOLS = [
  {
    icon: Search,
    title: "Model shelf",
    text: "Compare models before you call one.",
  },
  {
    icon: BookOpen,
    title: "Page reader",
    text: "Drop a link, get the short version.",
  },
  {
    icon: Boxes,
    title: "Tool index",
    text: "What people on Lokips are actually using.",
  },
];

export function NetworkPage() {
  return (
    <div className="px-4 py-4">
      <h1 className="text-lg font-semibold text-ink">Web Network</h1>
      <p className="mt-1 text-sm leading-relaxed text-muted">AI tools on Lokips.</p>
      <ul className="mt-5 flex flex-col gap-3">
        {TOOLS.map((tool) => (
          <li key={tool.title} className="flex items-center gap-3 rounded-lg border border-line px-3 py-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-md bg-blue-soft text-blue">
              <tool.icon className="size-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-semibold text-ink">{tool.title}</span>
              <span className="mt-0.5 block text-sm text-muted">{tool.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const ALERTS = [
  { name: "Arjun Mehta", avatar: "/media/drops/arjun.jpg", text: "liked Meera Iyer's drop" },
  { name: "Neha Kulkarni", avatar: "/media/drops/neha.jpg", text: "replied to Vikram Nair" },
  { name: "Ishita Banerjee", avatar: "/media/drops/ishita.jpg", text: "posted a drop" },
];

export function AlertsPage() {
  return (
    <div className="px-4 py-4">
      <h1 className="text-lg font-semibold text-ink">Alerts</h1>
      <ul className="mt-4">
        {ALERTS.map((alert) => (
          <li key={alert.name} className="flex items-center gap-3 border-b border-line py-3">
            <Avatar src={alert.avatar} name={alert.name} className="size-11 rounded-full" />
            <p className="text-sm leading-relaxed text-ink">
              <span className="font-semibold">{alert.name}</span> {alert.text}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProfileSheet({ id, onClose, onOpenDrop }: { id: string; onClose: () => void; onOpenDrop: () => void }) {
  const person = id === "me" ? null : PEOPLE.find((item) => item.id === id);
  const name = person?.name ?? "You";
  const handle = person?.id ?? "you";
  const line = person?.line ?? "Drops you post show on your circle for the day.";
  return (
    <div className="fixed inset-0 z-40 flex justify-center bg-paper text-ink">
      <div className="flex h-full w-full max-w-md flex-col">
        <header className="flex items-center px-2 pt-2 safe-pt">
          <button type="button" className="grid size-11 place-items-center" aria-label="Back" onClick={onClose}>
            <ChevronLeft className="size-6" />
          </button>
        </header>
        <div className="flex flex-1 flex-col items-center px-6 pt-6 text-center">
          <Avatar src={person?.avatar ?? ""} name={name} className="size-24 rounded-full" />
          <h1 className="mt-4 text-xl font-semibold">{name}</h1>
          <p className="mt-1 text-sm font-medium text-muted">@{handle}</p>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">{line}</p>
          <button type="button" className="press mt-6 h-12 rounded-full bg-blue px-5 text-sm font-semibold text-paper" onClick={onOpenDrop}>
            Open drop
          </button>
        </div>
      </div>
    </div>
  );
}

export function YouPage({ onPost }: { onPost: () => void }) {
  const { me, accountPrivate, setAccountPrivate } = useDrops();
  const count = me.segments.length;
  const followers = PEOPLE.filter((person) => (FOLLOWERS as readonly string[]).includes(person.id));
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <h1 className="sr-only">You</h1>
      <span className="grid size-yours place-items-center rounded-full bg-blue-soft text-lg font-semibold text-blue">
        You
      </span>
      <p className="mt-4 text-lg font-semibold text-ink">You</p>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted">
        Drops you post show on your circle for the day. Only your name is shown, never a handle.
      </p>
      <p className="mt-4 text-sm font-medium text-ink tabular-nums">
        {count === 0 ? "No drop posted yet" : count === 1 ? "1 drop posted" : `${count} drops posted`}
      </p>
      <button
        type="button"
        role="switch"
        aria-checked={accountPrivate}
        className={cn(
          "press mt-6 flex h-12 items-center gap-3 rounded-full px-4 text-sm font-semibold",
          accountPrivate ? "bg-ink text-paper" : "bg-wash text-ink",
        )}
        onClick={() => setAccountPrivate(!accountPrivate)}
      >
        <span className={cn("grid size-6 place-items-center rounded-full", accountPrivate ? "bg-pink text-white" : "bg-line text-muted")}>
          <Lock className="size-3.5" />
        </span>
        {accountPrivate ? "Private account" : "Public account"}
      </button>
      <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">
        {accountPrivate
          ? "Only followers can reply to your drops, including event drops. You can still track likes and views."
          : "Anyone can reply. Turn on a private account to limit replies to followers."}
      </p>
      <p className="mt-6 text-xs font-semibold tracking-[0.14em] text-muted uppercase">{followers.length} followers</p>
      <ul className="mt-3 flex flex-wrap justify-center gap-3">
        {followers.map((person) => (
          <li key={person.id} className="flex w-16 flex-col items-center gap-1">
            <Avatar src={person.avatar} name={person.name} className="size-11 rounded-full" />
            <span className="line-clamp-2 text-[11px] font-medium leading-tight text-ink">{person.name.split(" ")[0]}</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="press mt-6 h-12 rounded-md bg-blue px-5 text-sm font-semibold text-paper"
        onClick={onPost}
      >
        Post a drop
      </button>
    </div>
  );
}
