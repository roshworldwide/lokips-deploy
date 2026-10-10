type ToastProps = {
  tone: "ok" | "bad";
  text: string;
};

export function Toast({ tone, text }: ToastProps) {
  return (
    <div className={tone === "ok" ? "lp-toast lp-toast-ok" : "lp-toast lp-toast-bad"} role="status">
      {text}
    </div>
  );
}
