// Leave the underlying title or placeholder visible if Jellyfin has no artwork.
export function Artwork(props) {
  return (
    <img
      {...props}
      onError={(event) => {
        event.currentTarget.hidden = true;
      }}
    />
  );
}
