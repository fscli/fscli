import fs from 'fs/promises'
const js = String.raw

const { version } = JSON.parse(await fs.readFile('./package.json'))
fs.writeFile(
  './cli/version/index.js',
  js`
    export const version = "${version}"
    `
)
