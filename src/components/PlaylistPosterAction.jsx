import { Images } from "lucide-react";
import { useSession } from "../app/session.js";
import { api } from "../services/api.js";

export function PlaylistPosterAction({ playlist, disabled = false }) {
  const { user, tell, refreshMedia } = useSession();
  async function regenerate() {
    tell("Regenerating playlist poster…");
    try {
      await api("/veil/regenerate-playlist-poster", {}, "POST", { account: user.Id, id: playlist.Id });
      tell("Playlist poster updated");
      refreshMedia?.();
    } catch (error) {
      tell(error.message === "Unknown action."
        ? "Restart the VEIL server to enable playlist poster regeneration."
        : error.message || "Could not regenerate the playlist poster.");
    }
  }
  return <button type="button" disabled={disabled} onClick={regenerate}>
    <Images /> Regenerate poster
  </button>;
}
