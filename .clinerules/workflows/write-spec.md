
Write Developer Spec for Claude

This workflow must be run by the Tech Lead (DeepSeek) after you have identified the files that will be touched (e.g., from /map-context or your own knowledge).
It generates ACTIVE_SPEC.md in the project root, following the strict ARM Project structure.

---

Step 1: Gather Inputs

1. Ask: "What is the Feature Name for the spec?" (e.g., oauth-login) – use this in the file title.
2. Ask: "Provide the list of files that will be touched, one path per line, with a one‑line summary of what will change."
   (If you just ran /map-context, the list is already in environment; just confirm.)
3. Ask: "Is there any locked architecture decision you've already made? (e.g., new API route, shared component, data flow pattern)." Note the answer.

---

Step 2: Read and Understand the Files to Be Changed

· Read only the files in the provided list. Read each file entirely (use cat or read_file).
· For each file, note its current responsibilities, imports, and any patterns that must be preserved.

---

Step 3: Generate ACTIVE_SPEC.md

You must write the specification to //workspaces/arm-app/ACTIVE_SPEC.md and create a new file (and write too)in /workspaces/arm-app/docs/phase-specs please follow the naming convention for the phased specs. 

Follow this exact format – no extra fluff, no background explanation, just the executable spec.

Required Structure (and word budget):

· Whole document: under 500 words (strictly).
· Use emoji sections as shown; keep it scannable.
· Never refer to external docs — everything must be self-contained.

Template:

```markdown
# [Feature Name]

## 🎯 Why
[1-2 sentences explaining the goal. Use plain language.]

## 🏗️ Architecture Decisions (LOCKED)
- [Decision 1 – e.g., "Use server action at /api/verify-payment"]
- [Decision 2 – e.g., "New component <PaymentModal> lives in /components/modals/"]
- [Any other locked choice]
- Tech Lead must not leave this section open-ended.

## 📁 Files to Touch
| File Path | What to Do |
|-----------|------------|
| `src/routes/auth.ts` | Add `loginWithOAuth()` handler |
| `src/components/LoginButton.tsx` | Replace existing button with new OAuth flow |
| … | … |

## 🎨 UI Implementation (Copy‑Paste Ready)
Provide **exact** Tailwind/JSX code snippets for any new UI.  
If existing UI is to be reused, specify "Reuse <ExistingComponent> exactly as is — do not restyle."

Example clause:
```tsx
<button className="bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 px-4 rounded" onClick={startOAuth}>
  Sign in with Provider
</button>
```

✅ Acceptance Criteria (Binary)

· Clicking "Sign in" redirects to OAuth provider
· Successful callback creates a session and redirects to dashboard
· Error callback shows toast message
· All existing login flows still work

⚠️ Edge Cases (Already Handled)

· When OAuth provider is down: display user-friendly error message
· When user cancels OAuth: redirect back to login without session
· When token expires during flow: retry once silently

🚀 Implementation Order

1. Create the OAuth route handler
2. Modify the LoginButton component
3. Test the full flow manually
4. (Do not touch tracker or docs)

```

### Rules while writing the spec:

- **Front‑load all decisions** – Claude never needs to guess.
- **Code snippets must be exact copy‑paste** – include imports if needed, Tailwind classes verbatim.
- Every acceptance criterion must be a binary checkbox – no "maybe".
- The **Implementation Order** must be numbered and in the exact order the developer should follow.
- If a task requires no UI change, set the UI section to "None – no visual changes."

---

## Step 4: Save and Confirm

Write the generated spec to `/workspaces/arm-app/ACTIVE_SPEC.md` (overwrite if exists).  
Then output:

```

✅ ACTIVE_SPEC.md generated at /workspaces/arm-app/ACTIVE_SPEC.md.
Word count: [X]
Claude can now execute without reading any other files.

```

The Tech Lead (you) should then hand this spec over to Claude for development.
