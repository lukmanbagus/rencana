import React from 'react';

// Authentic Tabler Icons (https://tablericons.com) — 24x24 outline stroke=1.85
interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
}

function TablerSvg({
  size = 20,
  className = '',
  children,
  ...props
}: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export function TablerBrandCloudflare(props: IconProps) {
  return (
    <TablerSvg {...props}>
      <path d="M13.031 7.007c2.469 -.007 3.295 1.293 3.969 2.993c4 0 4.994 3.825 5 6h-20c-.001 -1.64 1.36 -2.954 3 -3c0 -1.5 1 -3 3 -3c.66 -1.942 2.562 -2.986 5.031 -2.993" />
      <path d="M12 13h6" />
      <path d="M17 10l-2.5 6" />
    </TablerSvg>
  );
}

export function TablerServerBolt(props: IconProps) {
  return (
    <TablerSvg {...props}>
      <path d="M3 7a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v2a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-2" />
      <path d="M15 20h-9a3 3 0 0 1 -3 -3v-2a3 3 0 0 1 3 -3h12" />
      <path d="M7 8v.01" />
      <path d="M7 16v.01" />
      <path d="M20 15l-2 3h3l-2 3" />
    </TablerSvg>
  );
}

export function TablerDatabase(props: IconProps) {
  return (
    <TablerSvg {...props}>
      <path d="M12 6m-7 0a7 3 0 1 0 14 0a7 3 0 1 0 -14 0" />
      <path d="M5 6v6c0 1.657 3.134 3 7 3s7 -1.343 7 -3v-6" />
      <path d="M5 12v6c0 1.657 3.134 3 7 3s7 -1.343 7 -3v-6" />
    </TablerSvg>
  );
}

export function TablerBucket(props: IconProps) {
  return (
    <TablerSvg {...props}>
      <path d="M12 7m-8 0a8 4 0 1 0 16 0a8 4 0 1 0 -16 0" />
      <path d="M4 7v8a4 4 0 0 0 4 4h8a4 4 0 0 0 4 -4v-8" />
    </TablerSvg>
  );
}

export function TablerMailFast(props: IconProps) {
  return (
    <TablerSvg {...props}>
      <path d="M3 7h3" />
      <path d="M3 11h2" />
      <path d="M17 18h4m-2 -2v4" />
      <path d="M11 19h-6a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v4" />
      <path d="M3 7l9 6l9 -6" />
    </TablerSvg>
  );
}

export function TablerClock(props: IconProps) {
  return (
    <TablerSvg {...props}>
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" />
      <path d="M12 7v5l3 3" />
    </TablerSvg>
  );
}

export function TablerCloudCheck(props: IconProps) {
  return (
    <TablerSvg {...props}>
      <path d="M11 18.004h-4.343c-2.572 -.004 -4.657 -2.011 -4.657 -4.487c0 -2.475 2.085 -4.482 4.657 -4.482c.393 -1.762 1.794 -3.2 3.675 -3.773c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.388 0 2.585 .82 3.138 2.007" />
      <path d="M15 19l2 2l4 -4" />
    </TablerSvg>
  );
}

export function TablerRefresh(props: IconProps) {
  return (
    <TablerSvg {...props}>
      <path d="M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4" />
      <path d="M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4" />
    </TablerSvg>
  );
}

export function TablerTerminal2(props: IconProps) {
  return (
    <TablerSvg {...props}>
      <path d="m8 9l3 3l-3 3" />
      <path d="M13 15h3" />
      <path d="M3 4m0 2a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2z" />
    </TablerSvg>
  );
}

export function TablerApi(props: IconProps) {
  return (
    <TablerSvg {...props}>
      <path d="M4 13h5" />
      <path d="M12 16v-8h3a2 2 0 0 1 2 2v1a2 2 0 0 1 -2 2h-3" />
      <path d="M20 8v8" />
      <path d="M9 16v-5.5a2.5 2.5 0 0 0 -5 0v5.5" />
    </TablerSvg>
  );
}

export function TablerPlugConnected(props: IconProps) {
  return (
    <TablerSvg {...props}>
      <path d="M7 12l5 5l-1.5 1.5a3.536 3.536 0 1 1 -5 -5l1.5 -1.5" />
      <path d="M17 12l-5 -5l1.5 -1.5a3.536 3.536 0 1 1 5 5l-1.5 1.5" />
      <path d="M3 21l2.5 -2.5" />
      <path d="M18.5 5.5l2.5 -2.5" />
      <path d="M10 11l-2 2" />
      <path d="M13 14l-2 2" />
    </TablerSvg>
  );
}

export function TablerSparkles(props: IconProps) {
  return (
    <TablerSvg {...props}>
      <path d="M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6" />
    </TablerSvg>
  );
}
