import { useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import AccountMenu from "./AccountMenu.jsx";
import "../styles/mobile-navigation.css";

export default function MobileNavigation({
  routes,
  route,
  user,
  logout,
  avatar,
}) {
  const [open, setOpen] = useState(false);
  const drawer = useRef(null);
  const primary = ["home", "search", "watchlist", "sources"]
    .map(id => routes.find(([key]) => key === id))
    .filter(Boolean);
  const secondary = routes.filter(([id]) =>
    ["movies", "tv", "explore", "downloads"].includes(id),
  );
  const activeRoute = ["library", "collections", "playlist"].includes(route) ? "sources" : route;
  const inDrawer = !primary.some(([key]) => key === activeRoute) && route !== "item";
  const close = () => setOpen(false);

  useEffect(() => setOpen(false), [route]);
  useEffect(() => {
    if (!open) return;
    const dialog = drawer.current;
    const mobile = matchMedia(
      "(max-width: 700px), (pointer: coarse) and (max-width: 960px)",
    );
    const resize = () => {
      if (!mobile.matches) setOpen(false);
    };
    dialog.showModal();
    mobile.addEventListener("change", resize);
    return () => {
      mobile.removeEventListener("change", resize);
      dialog.close();
    };
  }, [open]);

  const link = ([key, label, Icon]) => (
    <a
      key={key}
      href={"#" + key}
      onClick={close}
      aria-current={activeRoute === key ? "page" : undefined}
    >
      <Icon aria-hidden="true" />
      {label}
    </a>
  );

  return (
    <>
      <nav className="mobile-tabs" aria-label="Main">
        {primary.map(link)}
        <button
          aria-expanded={open}
          aria-haspopup="dialog"
          className={inDrawer ? "selected" : ""}
          onClick={() => setOpen(true)}
        >
          <Menu aria-hidden="true" />
          More
        </button>
      </nav>
      {open && (
        <dialog
          ref={drawer}
          className="mobile-drawer"
          aria-label="More"
          onCancel={(e) => {
            e.preventDefault();
            close();
          }}
          onClick={(e) => {
            if (e.target === drawer.current) close();
          }}
        >
          <div className="drawer-content">
            <header>
              <img src="/veil.svg" alt="VEIL" width="112" />
              <button aria-label="Close menu" onClick={close}>
                <X />
              </button>
            </header>
            <a className="drawer-profile" href="#profile" onClick={close}>
              {avatar}
              <strong>{user.Name}</strong>
            </a>
            <h2>Library</h2>
            <nav aria-label="Library">{secondary.map(link)}</nav>
            <h2>Account</h2>
            <AccountMenu user={user} logout={logout} close={close} />
          </div>
        </dialog>
      )}
    </>
  );
}
