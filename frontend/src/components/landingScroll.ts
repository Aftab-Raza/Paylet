import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export function animateLanding(root: HTMLElement) {
  const media = gsap.matchMedia();
  media.add({
    motion: "(prefers-reduced-motion: no-preference)",
    desktop: "(min-width: 901px) and (min-height: 740px)",
  }, context => {
    if (!context.conditions?.motion) return;
    const desktop = context.conditions.desktop;
    const select = gsap.utils.selector(root);
    const hero = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: { trigger: select(".editorial-hero")[0], start: "top top", end: "bottom top", scrub: true },
    });

    hero.to(select(".hero-slip-expense"), { y: desktop ? -100 : -12, rotation: desktop ? -18 : -2 }, 0)
      .to(select(".hero-slip-group"), { y: desktop ? 74 : 8, rotation: desktop ? 18 : 2 }, 0)
      .to(select(".hero-ledger-trail"), { xPercent: 5, yPercent: -12 }, 0);

    const story = select(".landing-sharing-story")[0];
    const pin = desktop && story.offsetHeight < window.innerHeight - 48;
    const split = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: pin ? story : select(".sharing-preview")[0],
        start: pin ? "center center" : "top 85%",
        end: pin ? () => "+=" + Math.round(window.innerHeight * 0.65) : "bottom 72%",
        scrub: true,
        pin,
        pinType: "transform",
        invalidateOnRefresh: true,
      },
    });
    split.from(select(".sharing-connector"), { scaleY: 0, transformOrigin: "center top", duration: 0.25 })
      .from(select(".receipt-initial"), { y: desktop ? 20 : 10, scale: 0.75, stagger: 0.13, duration: 0.3 })
      .from(select(".sharing-summary strong"), { x: -12, duration: 0.25 });
  }, root);

  let active = true;
  void document.fonts.ready.then(() => { if (active) ScrollTrigger.refresh(); });
  return () => {
    active = false;
    media.revert();
  };
}
