import { chromium } from '@playwright/test'
import { readFile, copyFile } from 'node:fs/promises'

const icon = await readFile('public/icons/arrow.svg', 'utf8')
const browser = await chromium.launch()
try {
  for (const size of [192, 512]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } })
    await page.setContent('<style>body{margin:0}svg{width:100%;height:100%}</style>' + icon)
    await page.screenshot({ path: 'public/icons/' + size + '.png' })
    await page.close()
  }
  await copyFile('public/icons/512.png', 'public/icons/maskable.png')
} finally {
  await browser.close()
}
