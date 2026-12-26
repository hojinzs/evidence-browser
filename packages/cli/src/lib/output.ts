import path from "node:path";

// Preserve actionable manifest and security errors from otherwise readable archives.
const corruptZipErrors = [
  /^End of Central Directory Record not found/,
  /^(Invalid|Cannot locate|Inconsistent) (ZIP64 End of )?Central Directory/,
  /^Central Directory contains/,
  /^Invalid (Local File Header|location for file data)/,
  /^(File data overflows file bounds|Unexpected end of file|CRC32 validation failed)/,
];

export function formatZipError(message: string, file: string): string {
  return corruptZipErrors.some((pattern) => pattern.test(message))
    ? `Not a valid ZIP file: ${path.basename(file)}`
    : message;
}

export function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

export function handleCommandError(err: unknown): never {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
