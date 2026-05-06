
Map Context (Project File Indexer for Specs)

This workflow is run by the Tech Lead (DeepSeek) before writing a spec.
It identifies every file that will be touched by an upcoming feature, without reading the entire repository.

Goal: Produce a definitive list of files and one‑line summaries, which feeds directly into /write-spec.

---

Step 1: Define the Feature Scope

1. Ask the user: "What feature or change are we planning?"
   Store the answer as FEATURE_DESC.
2. Ask: "Any initial clues on which areas / folders are involved? (e.g., 'auth', 'dashboard', 'payment')."
   If the user is unsure, that's fine — proceed with a broader scan.

---

Step 2: Lightweight Project Scan

Do not read every file. Instead:

1. Run tree -L 3 --dirsfirst /workspaces/arm-app/ (or ls -R /workspaces/arm-app/ if tree is unavailable). Limit output to 150 lines.
2. Identify the key entry‑point files: package.json, src/main.ts (or index.ts), src/router.ts, src/App.tsx, and any top‑level components/ or pages/ directories.
3. Read the first 30 lines only of each entry‑point file. This gives you import paths and high‑level structure without loading entire files.

---

Step 3: Produce the Candidate File List

Based on FEATURE_DESC and the structure you've seen, generate a list of files that will definitely or probably need changing.

Format (exactly):

```
src/routes/auth.ts - authentication routes and middleware
src/components/LoginModal.tsx - login modal component
src/utils/api-client.ts - HTTP client configuration
...
```

Rules:

· Only include files within /workspaces/arm-app/.
· Each line must contain the full relative path, a space, a hyphen, a space, and a one‑line summary of the file's current purpose / what will change.
· If you're unsure about a file, include it with a note, e.g. (potential).

---

Step 4: User Confirmation

1. Show the list to the user and ask: "Does this cover everything? Any files to add or remove?"
2. If changes are requested, update the list and re‑confirm.
3. Once confirmed, store the final list in the environment variable TOUCHED_FILES (Cline will keep it in session).

---

Step 5: Hand Off to Spec Writer

Print:

```
✅ File list confirmed.

TOUCHED_FILES is set and ready for /write-spec.
Run: /write-spec
```

The list will be automatically consumed by /write-spec in Step 1, so the user does not need to copy‑paste anything.

---

Important Constraints for DeepSeek

· Never read the entire codebase; stay within the entry‑point sampling.
· Do not generate the spec here — that's the job of /write-spec.
· Keep the final list concise; ideally 5–20 files.
