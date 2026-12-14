(() => {
  "use strict";

  const root = document.documentElement;
  const motion = root.classList.contains("motion"); // set in <head> when the reader hasn't asked for reduced motion
  const fineHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ---------- Top bar: border + reading progress ---------- */
  const topbar = document.querySelector(".topbar");
  const tabBar = document.querySelector(".slider__bar");
  let scrollQueued = false;
  const onScroll = () => {
    scrollQueued = false;
    topbar.classList.toggle("is-scrolled", window.scrollY > 8);
    // A divider under the project tabs once they are pinned below the top bar.
    if (tabBar) tabBar.classList.toggle("is-stuck", tabBar.getBoundingClientRect().top <= topbar.offsetHeight + 1);
    const max = root.scrollHeight - window.innerHeight;
    topbar.style.setProperty("--progress", max > 0 ? Math.min(1, window.scrollY / max).toFixed(4) : "0");
  };
  onScroll();
  window.addEventListener("scroll", () => {
    if (!scrollQueued) { scrollQueued = true; requestAnimationFrame(onScroll); }
  }, { passive: true });

  /* ---------- Mobile menu ---------- */
  const menuBtn = document.querySelector(".topbar__menu");
  const siteNav = document.getElementById("site-nav");
  if (menuBtn && siteNav) {
    const setMenu = (open) => {
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.setAttribute("aria-label", open ? "Close menu" : "Menu");
      siteNav.classList.toggle("is-open", open);
    };
    menuBtn.addEventListener("click", () => setMenu(menuBtn.getAttribute("aria-expanded") !== "true"));
    siteNav.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && siteNav.classList.contains("is-open")) { setMenu(false); menuBtn.focus(); }
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".topbar")) setMenu(false);
    });
    window.matchMedia("(min-width: 721px)").addEventListener("change", () => setMenu(false));
  }

  /* ---------- Nav: mark the section in view ---------- */
  const navLinks = [...document.querySelectorAll(".topbar__nav a")];
  const sections = navLinks
    .map((a) => document.querySelector(a.getAttribute("href")))
    .filter(Boolean);

  if ("IntersectionObserver" in window && sections.length) {
    const visible = new Map();
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => visible.set(e.target.id, e.isIntersecting));
        const current = sections.find((s) => visible.get(s.id));
        navLinks.forEach((a) => {
          const on = current && a.getAttribute("href") === `#${current.id}`;
          if (on) a.setAttribute("aria-current", "true");
          else a.removeAttribute("aria-current");
        });
      },
      { rootMargin: "-40% 0px -55% 0px" }
    );
    sections.forEach((s) => io.observe(s));
  }

  /* ---------- Hero name: one span per letter, for the entrance and hover ---------- */
  const title = document.querySelector(".intro__title");
  if (title) {
    const text = title.textContent.trim();
    const sr = document.createElement("span");
    sr.className = "sr-only";
    sr.textContent = text;
    const shown = document.createElement("span");
    shown.setAttribute("aria-hidden", "true");
    let n = 0;
    text.split(/\s+/).forEach((w, wi) => {
      if (wi) shown.append(" ");
      const word = document.createElement("span");
      word.className = "word";
      [...w].forEach((c) => {
        const ch = document.createElement("span");
        ch.className = "char";
        ch.textContent = c;
        ch.style.setProperty("--i", n++);
        word.append(ch);
      });
      shown.append(word);
    });
    title.replaceChildren(sr, shown);
    title.classList.add("is-split");
  }

  /* ---------- Hero: a dot field that follows the cursor and ripples on click ---------- */
  const hero = document.querySelector(".hero");
  const canvas = hero?.querySelector(".hero__canvas");
  const ctx = canvas?.getContext?.("2d");
  if (hero && ctx) {
    const GAP = 26;
    const R = 150; // cursor influence radius
    const LEVELS = 10;
    const base = [19, 22, 25, 0.13];
    const hot = [13, 107, 79, 0.85];
    const colors = Array.from({ length: LEVELS }, (_, i) => {
      const t = i / (LEVELS - 1);
      const mix = (a, b) => a + (b - a) * t;
      return `rgba(${mix(base[0], hot[0]) | 0},${mix(base[1], hot[1]) | 0},${mix(base[2], hot[2]) | 0},${mix(base[3], hot[3]).toFixed(3)})`;
    });

    let W = 0, H = 0, dots = new Float32Array(0);
    const ptr = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4, on: 0, want: 0 };
    const ripples = [];
    let running = false, inView = true, raf = 0;

    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = hero.clientWidth; H = hero.clientHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cols = Math.ceil(W / GAP), rows = Math.ceil(H / GAP);
      const ox = (W - (cols - 1) * GAP) / 2, oy = (H - (rows - 1) * GAP) / 2;
      dots = new Float32Array(cols * rows * 2);
      let k = 0;
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) { dots[k++] = ox + c * GAP; dots[k++] = oy + r * GAP; }
      if (!running) draw(performance.now());
    };

    const buckets = Array.from({ length: LEVELS }, () => []);
    const draw = (t) => {
      ctx.clearRect(0, 0, W, H);
      ptr.x += (ptr.tx - ptr.x) * 0.18;
      ptr.y += (ptr.ty - ptr.y) * 0.18;
      ptr.on += (ptr.want - ptr.on) * 0.08;
      while (ripples.length && t - ripples[0].t > 1600) ripples.shift();
      buckets.forEach((b) => (b.length = 0));

      for (let k = 0; k < dots.length; k += 2) {
        let x = dots[k], y = dots[k + 1];
        // Slow idle wave so the field breathes even without a cursor.
        let b = motion ? Math.pow(0.5 + 0.5 * Math.sin(x * 0.012 + y * 0.018 - t * 0.0011), 6) * 0.35 : 0;

        if (ptr.on > 0.01) {
          const dx = x - ptr.x, dy = y - ptr.y, d = Math.hypot(dx, dy);
          if (d < R) {
            const f = (1 - d / R) * ptr.on;
            b = Math.max(b, f * f * 1.1);
            const push = f * 9 / (d || 1);
            x += dx * push; y += dy * push;
          }
        }
        for (const rp of ripples) {
          const age = t - rp.t, radius = age * 0.55, band = 46;
          const diff = Math.abs(Math.hypot(x - rp.x, y - rp.y) - radius);
          if (diff < band) b += (1 - diff / band) * (1 - age / 1600) * 1.2;
        }
        const level = Math.min(LEVELS - 1, Math.round(Math.min(1, b) * (LEVELS - 1)));
        buckets[level].push(x, y, 1.1 + Math.min(1, b) * 2.1);
      }

      buckets.forEach((pts, i) => {
        if (!pts.length) return;
        ctx.fillStyle = colors[i];
        ctx.beginPath();
        for (let j = 0; j < pts.length; j += 3) {
          ctx.moveTo(pts[j] + pts[j + 2], pts[j + 1]);
          ctx.arc(pts[j], pts[j + 1], pts[j + 2], 0, Math.PI * 2);
        }
        ctx.fill();
      });
    };

    const loop = (t) => {
      draw(t);
      raf = requestAnimationFrame(loop);
    };
    const start = () => { if (!running && motion && inView && !document.hidden) { running = true; raf = requestAnimationFrame(loop); } };
    const stop = () => { running = false; cancelAnimationFrame(raf); };

    const local = (e) => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    hero.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      [ptr.tx, ptr.ty] = local(e);
      if (ptr.want === 0) { ptr.x = ptr.tx; ptr.y = ptr.ty; }
      ptr.want = 1;
    });
    hero.addEventListener("pointerleave", () => { ptr.want = 0; });
    hero.addEventListener("pointerdown", (e) => {
      if (!motion || e.target.closest("a, button")) return;
      const [x, y] = local(e);
      ripples.push({ x, y, t: performance.now() });
      if (ripples.length > 5) ripples.shift();
    });

    if ("ResizeObserver" in window) new ResizeObserver(size).observe(hero);
    else window.addEventListener("resize", size);
    size();

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([e]) => { inView = e.isIntersecting; inView ? start() : stop(); }).observe(hero);
    }
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
    start();
  }

  /* ---------- Count-up numbers ---------- */
  const countUp = (el) => {
    const target = Number(el.dataset.count);
    const suffix = el.dataset.suffix || "";
    const dur = 1500;
    const t0 = performance.now();
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      el.textContent = Math.round(target * (1 - Math.pow(1 - p, 4))) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  /* ---------- Scroll reveals ---------- */
  document.querySelectorAll("[data-stagger]").forEach((g) => {
    [...g.children].forEach((c, i) => c.style.setProperty("--d", i));
  });
  const revealEls = document.querySelectorAll("[data-reveal], [data-stagger]");
  const counters = document.querySelectorAll("[data-count]");

  if (motion && "IntersectionObserver" in window) {
    counters.forEach((el) => { el.textContent = "0" + (el.dataset.suffix || ""); });
    const rio = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const el = e.target;
        el.classList.add("is-in");
        rio.unobserve(el);
        const baseDelay = parseInt(el.style.getPropertyValue("--base"), 10) || 0;
        el.querySelectorAll("[data-count]").forEach((c, i) => setTimeout(() => countUp(c), baseDelay + i * 90));
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    revealEls.forEach((el) => rio.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("is-in"));
  }

  /* ---------- Magnetic buttons ---------- */
  if (motion && fineHover) {
    document.querySelectorAll(".btn, .copy").forEach((el) => {
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        el.style.transform = `translate(${(dx * 0.16).toFixed(1)}px, ${(dy * 0.28).toFixed(1)}px)`;
      });
      el.addEventListener("pointerleave", () => { el.style.transform = ""; });
    });
  }

  /* ---------- Screenshots tilt toward the cursor ---------- */
  if (motion && fineHover) {
    document.querySelectorAll(".shot__btn").forEach((btn) => {
      btn.addEventListener("pointermove", (e) => {
        const r = btn.getBoundingClientRect();
        const max = r.width > 480 ? 4 : 10;
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        btn.style.setProperty("--ry", `${(x * max).toFixed(2)}deg`);
        btn.style.setProperty("--rx", `${(-y * max).toFixed(2)}deg`);
      });
      btn.addEventListener("pointerleave", () => {
        btn.style.removeProperty("--rx");
        btn.style.removeProperty("--ry");
      });
    });
  }

  /* ---------- Project slider (desktop) / stacked list (phones) ---------- */
  const track = document.querySelector(".slider__track");
  if (track) {
    const slides = [...track.children];
    const tabs = [...document.querySelectorAll(".slider__tab")];
    const strip = document.querySelector(".slider__tabs");
    const pill = document.querySelector(".slider__pill");
    const prev = document.querySelector(".slider__arrow--prev");
    const next = document.querySelector(".slider__arrow--next");
    const now = document.querySelector(".slider__now");
    const bar = document.querySelector(".slider__bar");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    // On phones the projects stack vertically and the tabs become a jump menu.
    const phoneMQ = window.matchMedia("(max-width: 720px)");
    let stacked = phoneMQ.matches;
    let active = -1;

    // Number the lines and screenshots of each slide so they can enter one after another.
    slides.forEach((s) => {
      const parts = [...s.querySelectorAll(".project__text > *")];
      parts.forEach((p, i) => p.style.setProperty("--d", i));
      s.querySelectorAll(".shot").forEach((sh, i) => sh.style.setProperty("--d", i + 2));
    });

    const enter = (i) => {
      if (!motion) return;
      const s = slides[i];
      s.classList.remove("is-entering");
      void s.offsetWidth; // restart the animation
      s.classList.add("is-entering");
    };

    const placePill = () => {
      if (!pill || active < 0) return;
      const li = tabs[active].parentElement;
      pill.style.width = `${li.offsetWidth}px`;
      pill.style.transform = `translateX(${li.offsetLeft}px)`;
    };

    // Fade the edges of the tab strip when there are more tabs to scroll to.
    const updateFades = () => {
      const max = strip.scrollWidth - strip.clientWidth;
      strip.classList.toggle("fade-l", strip.scrollLeft > 4);
      strip.classList.toggle("fade-r", strip.scrollLeft < max - 4);
    };
    strip.addEventListener("scroll", updateFades, { passive: true });

    const fitHeight = () => {
      if (stacked) { track.style.height = ""; return; }
      if (active >= 0) track.style.height = `${slides[active].offsetHeight}px`;
    };

    const setActive = (i) => {
      if (i === active) return;
      active = i;
      tabs.forEach((t, n) => {
        if (n === i) t.setAttribute("aria-current", "true");
        else t.removeAttribute("aria-current");
      });
      placePill();
      // Scroll only the tab strip sideways; scrollIntoView would also move the page.
      const t = tabs[i].parentElement;
      let left = null;
      if (t.offsetLeft < strip.scrollLeft + 24) left = t.offsetLeft - 32;
      else if (t.offsetLeft + t.offsetWidth > strip.scrollLeft + strip.clientWidth - 24) left = t.offsetLeft + t.offsetWidth - strip.clientWidth + 32;
      if (left !== null) strip.scrollTo({ left, behavior: reduceMotion.matches ? "auto" : "smooth" });
      now.textContent = i + 1;
      now.classList.remove("is-ticking");
      void now.offsetWidth;
      now.classList.add("is-ticking");
      prev.disabled = i === 0;
      next.disabled = i === slides.length - 1;
      // A button that just hid itself at either end hands focus to the other one.
      if (document.activeElement === prev && prev.disabled) next.focus({ preventScroll: true });
      if (document.activeElement === next && next.disabled) prev.focus({ preventScroll: true });
      fitHeight();
    };

    const stickyOffset = () => (topbar?.offsetHeight || 0) + bar.offsetHeight;

    // While a button-driven scroll is animating, ignore the in-between positions.
    let steering = false;
    let steerTimer = 0;
    const syncToPosition = () => { if (!stacked) setActive(Math.round(track.scrollLeft / track.clientWidth)); };
    const endSteer = () => { steering = false; clearTimeout(steerTimer); syncToPosition(); };
    track.addEventListener("scrollend", endSteer);

    const go = (i, instant = false) => {
      i = Math.max(0, Math.min(slides.length - 1, i));
      const behavior = instant || reduceMotion.matches ? "auto" : "smooth";

      if (stacked) {
        setActive(i);
        const y = slides[i].getBoundingClientRect().top + window.scrollY - stickyOffset() + 1;
        window.scrollTo({ top: y, behavior });
        return;
      }

      if (!instant && i !== active) enter(i);
      steering = true;
      clearTimeout(steerTimer);
      steerTimer = setTimeout(endSteer, 900);
      track.scrollTo({ left: i * track.clientWidth, behavior });
      setActive(i);
      // If the reader is deep inside a tall slide, bring the top of the new one into view.
      const trackTop = track.getBoundingClientRect().top;
      const offset = stickyOffset();
      if (trackTop < offset) {
        window.scrollTo({ top: window.scrollY + trackTop - offset - 8, behavior });
      }
    };

    tabs.forEach((t, n) => t.addEventListener("click", () => go(n)));
    prev.addEventListener("click", () => go(active - 1));
    next.addEventListener("click", () => go(active + 1));

    // Desktop: keep tabs in sync when the track is swiped or scrolled directly.
    let ticking = false;
    track.addEventListener("scroll", () => {
      if (stacked || steering || ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        syncToPosition();
        ticking = false;
      });
    }, { passive: true });

    // Phones: highlight the tab of the project being read.
    let spyQueued = false;
    const spy = () => {
      spyQueued = false;
      if (!stacked) return;
      const line = stickyOffset() + 80;
      let i = 0;
      slides.forEach((s, n) => { if (s.getBoundingClientRect().top <= line) i = n; });
      setActive(i);
    };
    window.addEventListener("scroll", () => {
      if (stacked && !spyQueued) { spyQueued = true; requestAnimationFrame(spy); }
    }, { passive: true });

    // Arrow keys move between projects while focus is in the slider or its controls.
    document.querySelector("#projects").addEventListener("keydown", (e) => {
      if (stacked || e.target.closest(".viewer")) return;
      if (e.key === "ArrowRight") { e.preventDefault(); go(active + 1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); go(active - 1); }
    });

    // Tabbing into a slide that is off to the side brings it into view.
    track.addEventListener("focusin", (e) => {
      if (stacked) return;
      const i = slides.indexOf(e.target.closest(".project"));
      if (i >= 0 && i !== active) go(i, true);
    });

    // Recalculate height as images load and the window resizes.
    if ("ResizeObserver" in window) {
      const ro = new ResizeObserver(fitHeight);
      slides.forEach((s) => ro.observe(s));
    } else {
      window.addEventListener("resize", fitHeight);
    }
    // Mobile browsers fire resize when the address bar hides; only re-align when the width changes.
    let lastWidth = window.innerWidth;
    window.addEventListener("resize", () => {
      placePill();
      updateFades();
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      if (!stacked) go(active, true);
    });
    document.fonts?.ready.then(() => { placePill(); updateFades(); });

    // Switching between the phone and desktop layouts (e.g. rotating a tablet).
    phoneMQ.addEventListener("change", (e) => {
      stacked = e.matches;
      if (stacked) {
        track.style.height = "";
        slides.forEach((s) => s.classList.add("is-entering"));
        spy();
      } else {
        track.scrollLeft = active * track.clientWidth;
        fitHeight();
      }
      placePill();
      updateFades();
    });

    // Links such as #closer open that project.
    const fromHash = () => {
      const i = slides.findIndex((s) => `#${s.id}` === location.hash);
      if (i < 0) return;
      go(i, true);
      if (!stacked) document.querySelector("#projects").scrollIntoView();
    };
    window.addEventListener("hashchange", fromHash);

    setActive(0);
    updateFades();
    fromHash();
    requestAnimationFrame(() => pill?.classList.add("is-ready"));

    if (motion && "IntersectionObserver" in window) {
      // Desktop: the first slide plays its entrance the first time the slider scrolls into view.
      const sio = new IntersectionObserver(([e]) => {
        if (!e.isIntersecting) return;
        track.classList.add("is-seen");
        if (!stacked) enter(active);
        sio.disconnect();
      }, { threshold: 0.02 });
      sio.observe(track);
      // Phones: each project plays its entrance as it scrolls into view.
      const pio = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (stacked && e.isIntersecting && !e.target.classList.contains("is-entering")) enter(slides.indexOf(e.target));
        });
      }, { rootMargin: "0px 0px -12% 0px" });
      slides.forEach((s) => pio.observe(s));
    } else {
      track.classList.add("is-seen");
      slides.forEach((s) => s.classList.add("is-entering"));
    }
  }

  /* ---------- Contact: spotlight, local time, copy email ---------- */
  const contact = document.querySelector(".contact");
  if (contact && fineHover && motion) {
    contact.addEventListener("pointermove", (e) => {
      const r = contact.getBoundingClientRect();
      contact.style.setProperty("--sx", `${e.clientX - r.left}px`);
      contact.style.setProperty("--sy", `${e.clientY - r.top}px`);
    });
  }

  const clockWrap = document.querySelector(".contact__clock");
  const clock = clockWrap?.querySelector(".clock");
  if (clock && window.Intl) {
    try {
      const fmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" });
      const tickClock = () => { clock.textContent = fmt.format(new Date()); };
      tickClock();
      clockWrap.hidden = false;
      setInterval(tickClock, 15000);
    } catch (_) { /* time zone not supported: leave it hidden */ }
  }

  const copyBtn = document.querySelector(".copy");
  if (copyBtn && navigator.clipboard) {
    copyBtn.hidden = false;
    const label = copyBtn.querySelector(".copy__label");
    let resetTimer = 0;
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(copyBtn.dataset.copy);
        label.textContent = "Copied!";
        copyBtn.classList.add("is-done");
      } catch (_) {
        label.textContent = "Press Ctrl+C";
      }
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => { label.textContent = "Copy email"; copyBtn.classList.remove("is-done"); }, 2000);
    });
  }

  /* ---------- Screenshot viewer ---------- */
  const viewer = document.querySelector(".viewer");
  if (!viewer || typeof viewer.showModal !== "function") return; // old browsers: images stay inline

  const fig = viewer.querySelector(".viewer__fig");
  const count = viewer.querySelector(".viewer__count");
  const prevBtn = viewer.querySelector(".viewer__nav--prev");
  const nextBtn = viewer.querySelector(".viewer__nav--next");
  const closeBtn = viewer.querySelector(".viewer__close");

  const img = document.createElement("img");
  img.className = "viewer__img";
  img.decoding = "async";
  fig.prepend(img);

  let items = [];
  let index = 0;
  let galleryName = "";
  let opener = null;

  const fullSrc = (pictureImg) => {
    const source = pictureImg.closest("picture")?.querySelector('source[type="image/webp"]');
    return source ? source.getAttribute("srcset") : pictureImg.currentSrc || pictureImg.src;
  };

  const render = () => {
    const item = items[index];
    img.src = item.src;
    img.alt = item.alt;
    img.classList.remove("is-swap");
    void img.offsetWidth;
    img.classList.add("is-swap");
    count.textContent = `${galleryName} · ${index + 1} / ${items.length}`;
    const single = items.length < 2;
    prevBtn.hidden = single;
    nextBtn.hidden = single;
  };

  const step = (delta) => {
    if (items.length < 2) return;
    index = (index + delta + items.length) % items.length;
    render();
  };

  document.querySelectorAll("[data-gallery]").forEach((gallery) => {
    const figures = [...gallery.querySelectorAll(".shot")];
    const data = figures.map((f) => {
      const im = f.querySelector("img");
      return {
        src: fullSrc(im),
        alt: im.alt,
      };
    });

    figures.forEach((f, i) => {
      f.querySelector(".shot__btn").addEventListener("click", (e) => {
        opener = e.currentTarget;
        items = data;
        index = i;
        galleryName = gallery.dataset.gallery;
        render();
        viewer.showModal();
        root.style.overflow = "hidden";
        closeBtn.focus();
      });
    });
  });

  prevBtn.addEventListener("click", () => step(-1));
  nextBtn.addEventListener("click", () => step(1));
  closeBtn.addEventListener("click", () => viewer.close());

  viewer.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
    if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
  });

  // Click on the dark area (not the image or controls) closes.
  viewer.addEventListener("click", (e) => {
    if (e.target === viewer || e.target.classList.contains("viewer__stage") || e.target === fig) viewer.close();
  });

  // Swipe on touch screens.
  let touchX = null;
  viewer.addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  viewer.addEventListener("touchend", (e) => {
    if (touchX === null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
    touchX = null;
  });

  viewer.addEventListener("close", () => {
    root.style.overflow = "";
    img.removeAttribute("src");
    if (opener) opener.focus();
  });
})();
