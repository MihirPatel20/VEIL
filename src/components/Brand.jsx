const Brand = ({ compact = false }) => (
  <div className="brand">
    <picture>
      {compact && <source media="(max-width: 700px)" srcSet="/mark.svg?veil" />}
      <img src="/veil.svg" alt="VEIL" />
    </picture>
  </div>
);

export { Brand };
