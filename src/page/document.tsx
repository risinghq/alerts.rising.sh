import { HydrationScript, type JSX } from "@solidjs/web";

import { DAYS_SHOWN } from "../status/public-status";

const description = `Which rising.sh sites work now, and their last ${DAYS_SHOWN} days.`;

export default function Document(props: { children: JSX.Element }) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="description" content={description} />
        <link rel="canonical" href="https://status.rising.sh/" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="preload" href="/rising-display.woff2" as="font" type="font/woff2" crossorigin="" />
        <HydrationScript />
      </head>
      <body>{props.children}</body>
    </html>
  );
}
