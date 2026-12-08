const LAUNCH_PAGES = ['home', 'consoles', 'controls', 'captures', 'studio', 'network', 'settings']

/**
 * Reads a taskbar jump-list action from a command line. Accepts only
 * --nx-action=play:<console id> or --nx-action=page:<known page>; anything else is ignored.
 */
export function parseLaunchAction(argv: string[]): string | null {
  const arg = argv.find((a) => a.startsWith('--nx-action='))?.slice('--nx-action='.length) ?? ''
  if (/^play:[A-Za-z0-9]{1,64}$/.test(arg)) return arg
  if (arg.startsWith('page:') && LAUNCH_PAGES.includes(arg.slice(5))) return arg
  return null
}
