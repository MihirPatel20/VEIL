import { Artwork } from "./Artwork.jsx";
import AccountMenu from "./AccountMenu.jsx";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useSession } from "../app/session.js";
import { nav } from "../app/navigation.js";
import { Brand } from "./Brand.jsx";

function Avatar() {
  const { user } = useSession();
  return (
    <span className="avatar">
      {user.Name[0]}
      {user.PrimaryImageTag && (
        <Artwork
          src={
            "/jf/UserImage?userId=" + user.Id + "&tag=" + user.PrimaryImageTag
          }

          alt=""
        />
      )}
    </span>
  );
}
function Sidebar({ route, logout }) {
  const { user } = useSession(),
    [open, set] = useState(false);
  useEffect(() => set(false), [route]);
  return (
    <aside>
      <Brand compact />
      <nav>
        {nav.map(([key, label, Icon]) => (
          <a
            href={"#" + key}
            key={key}
            aria-current={(route === "playlist" ? "sources" : route) === key ? "page" : undefined}
          >
            <Icon />
            {label}
          </a>
        ))}
      </nav>
      {open && (
        <>
          <div className="veil" onClick={() => set(false)} />
          <AccountMenu user={user} logout={logout} close={() => set(false)} />
        </>
      )}
      <button aria-expanded={open} className="user" onClick={() => set(!open)}>
        <Avatar />
        <b>{user.Name}</b>
        <ChevronDown />
      </button>
    </aside>
  );
}

export { Avatar, Sidebar };
