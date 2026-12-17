# Testing auto-save and offline in Chrome

Test at <https://jeva-portal.vercel.app>, or locally with `npm run dev`. Both normally use the **same live database**, so your test reports appear in the shared demo.

## Set up

1. Sign in with the **Partner** demo button.
2. Click **New report**, enter a title and create it. Existing reports may not have an editable form.
3. Open DevTools: `Cmd+Option+I` on a Mac, `F12` or `Ctrl+Shift+I` on Windows.
4. Keep DevTools open. Its network settings apply only to that tab, and only while DevTools is open.

## 1. The connection drops while typing

1. Type in **Summary** and wait for **Saved**.
2. In the **Network** tab, change the dropdown that says **No throttling** to **Offline**.
3. Keep typing. The label should say **Saved on this device, waiting for internet**.
4. To see the stored text, open **Application → Local storage →** the site's address. Look for a key starting with `jeva-draft:`.
5. Set the dropdown back to **No throttling**.

**Expected:** the label returns to **Saved** within a few seconds, and the `jeva-draft:` key disappears.

**Don't refresh while set to Offline.** JEVA can't load without internet, so you'll get Chrome's offline page. Your text is still safe. Use test 2 to check a refresh.

## 2. Refresh with unsent text

This blocks only the saves, so the page itself can still load.

1. In DevTools, press `Cmd+Shift+P` (`Ctrl+Shift+P` on Windows), type `request blocking` and open the panel Chrome offers.
2. Turn blocking on and add this pattern: `*save_report_section*`. Some Chrome versions use a different pattern format; if so, follow the example shown in the panel.
3. Type something. The label should say **Saved on this device, waiting for internet**.
4. Refresh the page.

**Expected:** your text is still there.

5. Turn blocking off.

**Expected:** the label changes to **Saved** within about 30 seconds. It's slower than test 1 because Chrome doesn't announce a reconnection, so JEVA waits for its next retry. Clicking into a section and out again retries immediately.

## 3. Sending and signing out while offline

1. While online, fill in all three sections and attach a narrative and a financial file. Any small PDF works for both.
2. Set the network to **Offline** and type a little more.
3. Click **Send for review**.

**Expected:** a message says the report wasn't sent, and it stays a draft.

4. Click the sign-out icon.

**Expected:** a warning that some text isn't saved online. Choose **Stay signed in**.

5. Go back online and wait for **Saved**. Sending now works, but it locks the report, so do this last.

## 4. Two tabs

1. Open the same report in a second tab of the same window.

**Expected:** the second tab is read-only and has an **Edit here** button.

2. Type in the first tab. The text should appear in the second.
3. Click **Edit here** in the second tab.

**Expected:** the second tab becomes editable and the first becomes read-only.

## 5. Two computers (a conflict)

An Incognito window has separate storage, so it acts like another computer.

1. Open the report in a normal window. Type in **Summary** and wait for **Saved**.
2. Open the same report in an Incognito window, using the same **Partner** button.
3. In the **normal** window, go **Offline** and add some text to Summary.
4. In the **Incognito** window, type something different in Summary and wait for **Saved**.
5. Put the normal window back online.

**Expected:** the normal window shows both versions and asks which to keep. Nothing is overwritten until you choose.

## If something looks wrong

- **The form is read-only:** the report is open in another tab, or it has already been sent.
- **It still says "waiting for internet":** check that both **Offline** and request blocking are off.
- **To inspect the saves:** filter the Network tab by `save_report_section`. A `200` means saved. A `409` means newer text exists, which is expected in test 5.
