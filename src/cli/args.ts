export function readOption(args: string[], name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

export function hasFlag(args: string[], shortName: string, longName: string): boolean {
  return args.includes(`-${shortName}`) || args.includes(`--${longName}`);
}

export function stripFlags(args: string[], flags: Array<{ short: string; long: string }>): string[] {
  return args.filter((arg) => !flags.some((flag) => arg === `-${flag.short}` || arg === `--${flag.long}`));
}
