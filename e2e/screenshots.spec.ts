import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import { expect, test } from "@playwright/test"

import { makeTextMessage, seedDatabase, type SeedData } from "./fixtures"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DOCS_IMAGES_DIR = path.resolve(__dirname, "../docs/images")

test.beforeAll(() => {
  fs.mkdirSync(DOCS_IMAGES_DIR, { recursive: true })
})

// Navigate to a conversation route directly (not "/") so Home's
// auto-create-a-new-conversation effect never races with seedDatabase's writes.
test.beforeEach(async ({ page }) => {
  await page.goto("/#/c/__unseeded__")
})

test("hero shot: multi-message, multi-branch conversation renders", async ({ page }) => {
  const conversationId = "hero-convo"
  const m1 = makeTextMessage({
    id: "hero-m1",
    conversationId,
    parentId: null,
    role: "user",
    text: "What's a good name for a coffee shop?",
  })
  const m2 = makeTextMessage({
    id: "hero-m2",
    conversationId,
    parentId: m1.id,
    role: "assistant",
    text: "How about **Grounds & Wonder**? It's warm, a little whimsical, and easy to remember.",
  })
  const m3 = makeTextMessage({
    id: "hero-m3",
    conversationId,
    parentId: m2.id,
    role: "user",
    text: "I like it. Any taglines?",
  })
  const m4 = makeTextMessage({
    id: "hero-m4",
    conversationId,
    parentId: m3.id,
    role: "assistant",
    text: "\"Where every cup tells a story.\"\n\nShort, evocative, and works well on a sign or a cup sleeve.",
  })
  // A sibling branch off m2 so the branch-switcher has something to show
  const m2b = makeTextMessage({
    id: "hero-m2b",
    conversationId,
    parentId: m1.id,
    role: "assistant",
    text: "Consider **The Daily Grind** - punchy, familiar, and easy to say out loud.",
  })

  const seed: SeedData = {
    conversations: [
      {
        id: conversationId,
        title: "Coffee shop names",
        createdAt: Date.now() - 60000,
        updatedAt: Date.now(),
        activeLeafId: m4.id,
        endpointConfigId: null,
        retryFilterId: null,
      },
    ],
    messages: [m1, m2, m3, m4, m2b],
  }

  await seedDatabase(page, seed)
  await page.goto(`/#/c/${conversationId}`)
  await page.reload()

  await expect(page.getByText("Coffee shop names")).toBeVisible()
  await expect(page.getByText("Grounds & Wonder")).toBeVisible()
  await expect(page.getByText(/tells a story/)).toBeVisible()

  const messageCount = await page.locator('[data-slot="message"]').count()
  expect(messageCount).toBe(4)

  await page.screenshot({ path: path.join(DOCS_IMAGES_DIR, "screenshot.png") })
})

test("branch navigation: switching between sibling branches updates the visible text", async ({
  page,
}) => {
  const conversationId = "branch-convo"
  const root = makeTextMessage({
    id: "branch-root",
    conversationId,
    parentId: null,
    role: "user",
    text: "Give me a one-line joke.",
  })
  const branchA = makeTextMessage({
    id: "branch-a",
    conversationId,
    parentId: root.id,
    role: "assistant",
    text: "I told my computer I needed a break, and now it won't stop sending me KitKats.",
  })
  const branchB = makeTextMessage({
    id: "branch-b",
    conversationId,
    parentId: root.id,
    role: "assistant",
    text: "Why do programmers prefer dark mode? Because light attracts bugs.",
  })
  const branchC = makeTextMessage({
    id: "branch-c",
    conversationId,
    parentId: root.id,
    role: "assistant",
    text: "I would tell you a UDP joke, but you might not get it.",
  })

  const seed: SeedData = {
    conversations: [
      {
        id: conversationId,
        title: "One-line jokes",
        createdAt: Date.now() - 60000,
        updatedAt: Date.now(),
        activeLeafId: branchA.id,
        endpointConfigId: null,
        retryFilterId: null,
      },
    ],
    messages: [root, branchA, branchB, branchC],
  }

  await seedDatabase(page, seed)
  await page.goto(`/#/c/${conversationId}`)
  await page.reload()

  await expect(page.getByText(/KitKats/)).toBeVisible()
  await expect(page.getByText("1/3")).toBeVisible()

  const nextButton = page.getByRole("button", { name: "Next branch" })
  await nextButton.click()
  await expect(page.getByText("2/3")).toBeVisible()
  await expect(page.getByText(/dark mode/)).toBeVisible()

  await nextButton.click()
  await expect(page.getByText("3/3")).toBeVisible()
  await expect(page.getByText(/UDP joke/)).toBeVisible()

  await page.screenshot({ path: path.join(DOCS_IMAGES_DIR, "branching.png") })
})

test("multi-image compression preview: attaching two images shows independent real compressed sizes", async ({
  page,
}) => {
  const conversationId = "image-convo"
  const seed: SeedData = {
    conversations: [
      {
        id: conversationId,
        title: "New chat",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        activeLeafId: null,
        endpointConfigId: null,
        retryFilterId: null,
      },
    ],
    messages: [],
  }
  await seedDatabase(page, seed)
  await page.goto(`/#/c/${conversationId}`)
  await page.waitForTimeout(500)

  const fileInput = page.locator('input[type="file"]')
  await fileInput.setInputFiles([
    path.join(__dirname, "fixtures", "sample-1.png"),
    path.join(__dirname, "fixtures", "sample-2.png"),
  ])

  // wait for the debounced compression pass to run for both attachments
  await page.waitForTimeout(1000)

  const thumbnails = page.locator('button:has(img)')
  await expect(thumbnails).toHaveCount(2)

  await thumbnails.first().click()
  const dialog = page.getByRole("dialog", { name: "File Preview" })
  await expect(dialog).toBeVisible()

  const sizeReadout = dialog.getByText(/compressed size/i).locator("..").getByText(/KB|MB/)
  await expect(sizeReadout).not.toHaveText("...")

  const qualityInput = dialog.locator('#quality input[type="range"]')
  const sizeTextBefore = await sizeReadout.textContent()

  await qualityInput.focus()
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("ArrowLeft")
  }
  await page.waitForTimeout(500)

  const sizeTextAfter = await sizeReadout.textContent()
  expect(sizeTextAfter).not.toBe(sizeTextBefore)

  await page.screenshot({ path: path.join(DOCS_IMAGES_DIR, "compression-preview.png") })
})
