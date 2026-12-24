# Parent Portal & Notices (Phase 4)

Parents/guardians can sign in and see only their own children: fee
status and balance, fee history, payment receipts, and school notices.
No paid SMS is needed — the school office issues the PIN.

## For the school office (Administrator)

1. Go to **Settings → Parent Portal & Notices**.
2. Create a parent account with the guardian's name and mobile number.
   Children whose **guardian phone** matches are linked automatically.
   Leave the PIN empty to generate one, or type your own (4–8 digits).
3. Give the PIN to the parent. It is shown **once** — use **Reset PIN**
   if it is lost (the old PIN stops working immediately).
4. Publish notices for **all parents** or **one class only** (class name
   must match student records exactly, e.g. `Class 1`). Notices can be
   hidden or deleted at any time.

## For parents

1. Open the school system address and go to **/parent**
   (for example `https://school-fee-manager-one.vercel.app/parent`).
2. Sign in with your mobile number and the PIN from the school office.
   If the office gave you a school code, enter it too.
3. You see your children, their fee balance, fee history, payment
   receipts and school notices. Nothing else is visible.

## Safety rules built in

- A parent only ever sees children explicitly linked to their account;
  asking for any other child returns "not found".
- Parent accounts and notices belong to one school; another school's
  parents and notices are invisible (multi-school isolation).
- Parent sign-in tokens cannot be used as staff tokens, and staff
  tokens cannot be used in the parent portal.
- Five wrong PIN attempts lock the account for 15 minutes; the office
  can reset the PIN to unlock immediately.
- Parent PINs are stored hashed, never shown after creation, and are
  not included in backup exports (accounts are preserved on restore,
  like staff users).

## Homework diary & leave applications (Phase 5)

- **Homework**: staff use the **Homework Diary** page to add homework
  per class, subject and date (section optional — empty means all
  sections; draft entries stay hidden). Parents see published homework
  for their children's class/section in the portal, labelled with the
  child it is for.
- **Leave**: a parent applies for a linked child with dates and a
  reason, and can cancel while it is pending. The administrator
  approves or rejects it (with an optional note) on the **Leave
  Applications** page. Approving marks **Leave** in attendance for
  every date in the range — creating attendance rows when missing and
  overwriting an earlier Present/Absent mark, with the application
  number in the remark. Rejecting or cancelling never changes
  attendance. Parents see the status and the school's note.
- **Urdu**: the portal has an اردو / English switch; Urdu is
  right-to-left. The choice is remembered on the device.
- **Install the app (PWA)**: on a phone, open the portal and use the
  browser menu "Add to Home Screen" / "Install app". The installed app
  opens the parent portal and shows a basic offline shell without
  internet; fee, homework and leave data always load fresh from the
  school system and are never stored by the offline shell.
