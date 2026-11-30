// "Added to cart" animation: the dish's photo (a small round copy) flies in an arc from the button
// that was pressed to the navbar's cart icon, then the icon bounces (CART_BUMP, see Navbar).
// Browser only. With reduced motion, only the icon's bump happens.

export const CART_BUMP = "cart:bump";

// The cart icon on screen (the navbar has one for phones and one for desktops; one is hidden)
function cartIcon(): HTMLElement | null {
  const icons = [...document.querySelectorAll<HTMLElement>("[data-cart-icon]")];
  return icons.find((el) => el.getBoundingClientRect().width > 0) ?? null;
}

export function flyToCart(from: HTMLElement, image?: string | null) {
  const bump = () => window.dispatchEvent(new Event(CART_BUMP));
  const target = cartIcon();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!target || reduced || typeof Element.prototype.animate !== "function") return bump();

  const a = from.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const size = 56;
  const startX = a.left + a.width / 2 - size / 2;
  const startY = a.top + a.height / 2 - size / 2;
  const dx = b.left + b.width / 2 - size / 2 - startX;
  const dy = b.top + b.height / 2 - size / 2 - startY;

  const ball = document.createElement("div");
  ball.setAttribute("aria-hidden", "true");
  Object.assign(ball.style, {
    position: "fixed",
    left: `${startX}px`,
    top: `${startY}px`,
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: "9999px",
    zIndex: "9999",
    pointerEvents: "none",
    background: image ? `#0d3b52 center / cover no-repeat url("${image.replace(/"/g, '\\"')}")` : "#0d3b52",
    boxShadow: "0 0 0 3px #fff, 0 12px 30px rgba(6, 30, 45, 0.45)",
    willChange: "transform, opacity",
  });
  // Inside an open dialog (the dish details) it must fly in the dialog's layer, above the backdrop
  (from.closest("dialog[open]") ?? document.body).appendChild(ball);

  // An arc: up first (lift), then across and into the icon, shrinking and spinning a little
  const lift = Math.min(-80, dy * 0.35 - 60);
  const anim = ball.animate(
    [
      { transform: "translate(0, 0) scale(0.4)", opacity: 0 },
      { transform: "translate(0, -10px) scale(1.1)", opacity: 1, offset: 0.12 },
      { transform: `translate(${dx * 0.45}px, ${lift}px) scale(0.85) rotate(120deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.2) rotate(300deg)`, opacity: 0.6 },
    ],
    { duration: 850, easing: "cubic-bezier(0.45, 0, 0.25, 1)" }
  );
  anim.onfinish = () => {
    ball.remove();
    bump();
  };
  anim.oncancel = () => ball.remove();
}
