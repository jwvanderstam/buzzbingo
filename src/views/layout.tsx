import { raw } from "hono/html";
import type { Child } from "hono/jsx";

export function Layout(props: { title: string; bodyClass?: string; script?: string; children: Child }) {
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
          <meta name="theme-color" content="#14100a" />
          <title>{props.title}</title>
          <link rel="stylesheet" href="/css/app.css" />
          {props.script && <script type="module" src={`/js/${props.script}.js`} />}
        </head>
        <body class={props.bodyClass}>{props.children}</body>
      </html>
    </>
  );
}

/** Simple centred page for forms and messages. */
export function Page(props: { title: string; script?: string; children: Child }) {
  return (
    <Layout title={`${props.title} · Buzzword Bingo`} bodyClass="page" script={props.script}>
      <main class="sheet">
        <p class="brand">
          <img class="mascot" src="/img/mascot.svg" alt="" width="42" height="48" />
          <a href="/">Tremendous Buzzword Bingo</a>
        </p>
        {props.children}
      </main>
    </Layout>
  );
}

export function Message(props: { title: string; text: string; link?: { href: string; label: string } }) {
  return (
    <Page title={props.title}>
      <h1>{props.title}</h1>
      <p>{props.text}</p>
      {props.link && (
        <p>
          <a class="btn" href={props.link.href}>
            {props.link.label}
          </a>
        </p>
      )}
    </Page>
  );
}

export function ErrorNote(props: { text?: string }) {
  return props.text ? (
    <p class="error" role="alert">
      {props.text}
    </p>
  ) : null;
}
