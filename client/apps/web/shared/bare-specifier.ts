/** Whether a module path is a library's own rather than a file beside the module. */
export function bare(specifier: string): boolean {
  return !/^(?:\.{0,2}\/|[a-z][a-z0-9+.-]*:)/i.test(specifier);
}
