# VEIL account menu for Vite

## Install on Windows

The account menu is already integrated. For an older unmodified sidebar in this layout, run the installer from the project root. It saves the original files in backups/before-admin/.

~~~powershell
node scripts/install-admin.mjs
npm.cmd run build
npm.cmd start
~~~

Open http://127.0.0.1:4317 and click the profile at the bottom left. This assumes your Vite project already has dependencies installed, including lucide-react. For a fresh checkout run npm.cmd ci before building. The new routes use your existing /jf proxy. For Vite hot reload leave the Node process running and run npm.cmd run dev in a second terminal. If the development proxy rejects login, use port 4317 for verification. Your proxy needs to handle the Vite origin and forward the session cookie.

## Account tools

- Profile, Settings, Watch history and Sign Out keep their existing destinations.
- Quick Connect authorizes an additional device as the current account. Only approve a code you requested on your own device. The server must enable Quick Connect.
- Jellyfin Enhanced opens Jellyfin Web. Use its profile menu or the backtick shortcut there. This optional plugin runs in Jellyfin Web. You may need a separate sign-in. No token is passed in the link.
- Dashboard shows server details, user count, sessions, playback status and scheduled tasks. Refresh retrieves a new snapshot. Use the full dashboard link for other administration.
- Metadata Manager searches up to 40 matching titles. Select a movie, series, episode, collection or video and edit the title, rating or overview. Confirm to update the shared Jellyfin record. This affects every user. Reopen a title if the server reports a conflict. If the server omits required metadata fields the editor blocks saving and offers the Jellyfin Web item page. No delete or account-management operations are included.

The local server checks the signed-in user's current Jellyfin policy for every admin request. Menu visibility alone never grants permissions. Installation does not call Jellyfin or change media.

## Restore

To restore the two files from backups/before-admin/ with the server build path adjusted for this layout, run the following commands. Save any later edits elsewhere first. The added modules can remain unused.

~~~powershell
node scripts/install-admin.mjs --restore
npm.cmd run build
npm.cmd start
~~~

## If your local version has diverged

The installer targets the original Sidebar and proxy functions after the described Vite migration. It stops if the expected hooks are missing. If you prefer to integrate manually, keep your existing Vite config, player and static serving code.

The current sidebar lives in src/components/Sidebar.jsx. For a legacy single-file version, import the menu in src/App.jsx:

~~~jsx
import AccountMenu from "./components/AccountMenu.jsx";
~~~

Inside Sidebar, replace only the existing div with className="menu" with the following component. Keep the backdrop, open state and profile trigger. Adjust the state setter name to your local code.

~~~jsx
<AccountMenu user={user} logout={logout} close={() => set(false)} />
~~~

In server/server.mjs import the handler:

~~~js
import { veilAdmin } from "./veil-admin.mjs";
~~~

Insert the following inside the authenticated request handler after the existing host, origin, CSRF and session checks, before the generic Jellyfin route allowlist. Use the existing verified session and server-generated authorization header. Do not use values from the request body for these fields.

~~~js
if (url.pathname.startsWith("/jf/veil/")) {
  return veilAdmin(req, res, {server: s.server, authorization: auth(s)});
}
~~~

Rebuild and restart the Node process. No package.json or vite.config.mjs changes are needed.
