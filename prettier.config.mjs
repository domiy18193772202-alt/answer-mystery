/** @type {import('prettier').Config} */
const config = {
  printWidth: 100,
  semi: true,
  singleQuote: true,
  trailingComma: 'all',
  // This Windows workspace is checked out with core.autocrlf=true. Preserve each
  // file's existing line-ending convention so formatting checks do not rewrite
  // frozen historical artifacts solely from CRLF/LF conversion.
  endOfLine: 'auto',
};

export default config;
