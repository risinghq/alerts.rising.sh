// The plugin's own declaration brings the types of the browser, which hide those of the Worker.
declare module "virtual:solid-ssr-handler" {
  interface Event {
    locals: import("./page/locals").PageLocals;
  }

  export function handleRequest(
    request: Request,
    options: { event: Event; serverFunctions: { event: Event } },
  ): Promise<Response>;
}
