// A small spinning ring for a button while its action runs (it takes the button's text colour).
// Put it in place of the button's icon: {busy ? <Spinner /> : <Check size={15} />}
export default function Spinner({ size = 15, className = "" }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className={`inline-block shrink-0 rounded-full border-2 border-current border-t-transparent animate-spin ${className}`}
    />
  );
}
