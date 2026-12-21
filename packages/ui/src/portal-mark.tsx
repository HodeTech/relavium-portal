// Access monogram. The open counter and angled leg stay distinct at 20px.
export function PortalMark() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="portal-mark"
      width="34"
      height="34"
      viewBox="0 0 40 40"
      aria-hidden="true"
    >
      <path
        fill="var(--ink,#172b25)"
        d="M3 14C3 7.37 8.37 2 15 2h9a13 13 0 0 1 0 26h-1.2l-6.5-8H24a5 5 0 0 0 0-10h-9a4 4 0 0 0-4 4v23H3z"
      />
      <path fill="var(--rust,#c34e23)" d="M14 22.5 26 37h11L18.4 15.5Z" />
    </svg>
  );
}
