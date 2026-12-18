import { useEffect, useRef, useState } from "react";

// Leave the underlying title or placeholder visible if Jellyfin has no artwork.
export function Artwork({ onLoad, onError, ...props }) {
  const ref = useRef(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(Boolean(ref.current?.complete && ref.current?.naturalWidth > 0));
  }, [props.src]);

  return (
    <img
      ref={ref}
      {...props}
      data-loaded={loaded ? "true" : undefined}
      onLoad={(event) => {
        setLoaded(true);
        onLoad?.(event);
      }}
      onError={(event) => {
        event.currentTarget.hidden = true;
        onError?.(event);
      }}
    />
  );
}
