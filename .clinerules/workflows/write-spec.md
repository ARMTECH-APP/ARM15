# Write Context Brief for Claude (The Engineer)

This workflow must be run by the Tech Lead (DeepSeek) after you have identified the files that will be touched (e.g., from /map-context or your own knowledge).
It generates ACTIVE_SPEC.md in the project root, following the strict ARM Project structure.

**CRITICAL RULE:** You are the Scout/Architect. Claude is the Senior Engineer. **DO NOT WRITE THE IMPLEMENTATION CODE.** Your job is to define the "What", the "Where", and the "Constraints". Leave the "How" (the actual React/TypeScript code) to Claude's reasoning capabilities.

---

### Step 1: Gather Inputs

1. Ask: "What is the Feature Name for the spec?" (e.g., oauth-login) – use this in the file title.
2. Ask: "Provide the list of files that will be touched, one path per line, with a one‑line summary of what will change."
3. Ask: "Are there any strict constraints or locked architecture decisions? (e.g., must use inline styles, no new DB queries, must reuse existing state)." Note the answer.

---

### Step 2: Read and Map the Territory

- Read only the files in the provided list. Read each file entirely (use cat or read_file).
- For each file, extract the **Context**: What state variables currently exist? What do the database queries look like? What props are being passed? 
- You must gather enough context so Claude does not have to blindly search the codebase.

---

### Step 3: Generate ACTIVE_SPEC.md

You must write the specification to `/workspaces/arm-app/ACTIVE_SPEC.md` and create a copy in `/workspaces/arm-app/docs/phase-specs/` following the phased naming convention.

Follow this exact format – no extra fluff, no background explanation. Keep it under 500 words.

**Template:**

```markdown
# [Feature Name]

## 🎯 The Goal[1-2 sentences explaining what we are trying to achieve from a user/business perspective.]

## 🗺️ Context & Data Flow
- **Current State:**[e.g., "The `availabilityMap` currently stores the full `AvailabilityResponse` object."]
- **Database/Types:**[e.g., "`availability_note` is already typed as `string | null` in the DB."]
- **Existing Patterns:**[e.g., "The Grid uses a `useMemo` to build rows based on visible players."]

## 📁 Files to Modify & Objectives
*(Do not write the code. Explain what needs to be achieved in each file.)*

1. `path/to/file1.ts`
   - **Objective:** [e.g., Append `availability_note` to the existing Supabase `.select()` call.]
2. `path/to/file2.tsx`
   - **Objective:**[e.g., Derive whether a player has a note using the existing `availabilityMap`. Render a speech bubble icon next to the player's name if true.]

## 🚧 Constraints & Rules (LOCKED)
-[Constraint 1 – e.g., "No new database queries. Append to existing ones."]
-[Constraint 2 – e.g., "Use inline `style={}` objects exclusively. No Tailwind classes."]
-[Constraint 3 – e.g., "Do not create new React state if the data can be derived from existing props/memos."]

## ✅ Acceptance Criteria (Binary)
- [ ] [Criterion 1]
- [ ] [Criterion 2]
- [ ] All existing functionality remains unbroken.
- [ ] Zero TypeScript errors on build.

## ⚠️ Edge Cases for Claude to Handle
-[Edge Case 1 – e.g., "Handle cases where the note is just empty whitespace."]
-[Edge Case 2 – e.g., "Handle cases where the player has no availability record at all."]

## 🚀 Implementation Order
1. [Step 1]
2. [Step 2]
3. [Step 3]
Rules while writing the spec:
Provide Context, Not Code: Claude needs to know what variables exist, not the exact JSX to write.

Front-load Constraints: If a specific UI pattern or data flow must be followed, state it clearly in the Constraints section.

Every acceptance criterion must be a binary checkbox.

Step 4: Save and Confirm
Write the generated spec to /workspaces/arm-app/ACTIVE_SPEC.md (overwrite if exists).
Then output:

code
Code
✅ ACTIVE_SPEC.md generated at /workspaces/arm-app/ACTIVE_SPEC.md.
Word count: [X]
Claude now has the context and constraints required to engineer the solution.