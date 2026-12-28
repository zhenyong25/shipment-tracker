// @vitest-environment node
import { expect, it } from 'vitest'
import { unpackEmails } from './dropped'

const email = (attachment = '') => new File([[
  'From: a@example.com', 'To: b@example.com', 'Subject: Test', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="X"', '',
  '--X', 'Content-Type: text/plain', '', 'See attached.', attachment, '--X--', '',
].join('\r\n')], 'mail.eml')
const PDF = ['--X', 'Content-Type: application/octet-stream; name="bl.pdf"', 'Content-Transfer-Encoding: base64', 'Content-Disposition: attachment; filename="bl.pdf"', '', btoa('%PDF-1.4 test')].join('\r\n')

it('takes the PDFs out of a saved email', async () => {
  const { files, problems } = await unpackEmails([email(PDF), new File(['x'], 'other.pdf')])
  expect(files.map((f) => f.name)).toEqual(['bl.pdf', 'other.pdf'])
  expect(await files[0]!.text()).toBe('%PDF-1.4 test')
  expect(problems).toEqual([])
})
it('says why nothing came out', async () => {
  const { files, problems } = await unpackEmails([email(), new File(['x'], 'mail.msg')])
  expect(files).toEqual([])
  expect(problems[0]).toContain('no PDF attached')
  expect(problems[1]).toContain('Outlook')
})
