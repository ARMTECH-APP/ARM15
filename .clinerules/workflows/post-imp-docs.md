
# Post-Implementation Documentation Cleanup

This workflow must be run by the Tech Lead (DeepSeek) **immediately after Claude says "Handing back to Tech Lead."**  
It reads the just‑completed `ACTIVE_SPEC.md`, updates all trackers and docs, and archives the spec.

---

## Step 1: Gather the Completed Task Info

1. Read `/workspaces/arm-app/ACTIVE_SPEC.md`.  
   Extract the **Task Name** (the first heading or the `🎯 Why` objective) and the list of **Acceptance Criteria**.

2. Ask the user:
   - "What is the primary objective? (1 sentence)"  
     If you already found it in `ACTIVE_SPEC.md`, confirm it with the user and let them edit.
   - "Which tasks were completed? List each as a bullet."  
     Show the acceptance criteria from the spec as a suggestion; let the user tick off / add any.
   - "Were any **architecture decisions** locked this session?" (yes/no)  
     If yes: "Tell me the new colors, components, or structural patterns."
   - "Were any **database changes** made?" (yes/no)  
     If yes: "Tell me the migration number (e.g., `013_new_feature.sql`) and any new tables/columns."

Store all answers in environment for the remaining steps. Use the current UTC timestamp: `YYYY-MM-DD HH:MM`.

---

## Step 2: Update the Session Log

File: `/workspaces/arm-app/.docs/SESSION_LOG.md`

1. Read the first 5 lines of the file to see the existing header.
2. Prepend a new entry **at the very top** of the file using the **exact required format**:

```markdown
## [YYYY-MM-DD HH:MM] Session Summary
- **Primary Objective:** [Collected objective]
- **Tasks Completed:**
  - [x] [Task 1]
  - [x] [Task 2]
- **Architecture / Database Decisions Locked:**
  - [details, or "None"]
- **Next Up:** [the first uncompleted task from ARM-TRACKER.md's In Progress or To Do]
```

1. To get the "Next Up" item, read /workspaces/arm-app/.docs/ARM-TRACKER.md and pick the topmost [ ] task under 🏃 In Progress or 📋 To Do.

---

Step 3: Update the Tracker

File: /workspaces/arm-app/.docs/ARM-TRACKER.md

1. Read the full file.
2. Locate the task in 🏃 In Progress that matches the just‑completed work. If you cannot identify it, ask the user to point it out.
3. Move that task under ✅ Done (Recent), adding the completion date:
   ```
   - [x] **[Feature/Bug]**: [Title] - [Description] (Completed: YYYY-MM-DD)
   ```
4. Do not re‑order the other sections; just move that one line.

---

Step 4: Architecture Update (if applicable)

File: /workspaces/arm-app/.docs/architecture.md

Only if the user confirmed that architecture decisions were locked:

1. Read the file.
2. Add any new colors / hex codes to the "UI/UX Guidelines" section (in alphabetical or logical order).
3. Add any new major components to the "Core App Structure" hierarchy, using the same nesting style.
4. If nothing structural or visual changed, skip this step entirely.

---

Step 5: Database Schema Update (if applicable)

File: /workspaces/arm-app/.docs/database_schema.md

Only if the user confirmed database changes:

1. Read the file.
2. Append the new migration number to the "Migrations Tracker" list.
3. Add any new tables or columns to the "Supabase Tables" outline, mirroring the existing format.
4. If the database was not touched, skip this step.

---

Step 6: Archive the Completed Spec

1. Create the directory if it doesn't exist: mkdir -p /workspaces/arm-app/docs/phase-specs
2. Move ACTIVE_SPEC.md to /workspaces/arm-app/docs/phase-specs/ and rename it to [TaskName]_COMPLETED_SPEC.md.
   Use the Task Name you extracted in Step 1, replacing spaces with hyphens (-).
3. Confirm to the user: Spec archived as /workspaces/arm-app/docs/phase-specs/[TaskName]_COMPLETED_SPEC.md.

---

Final Confirmation

Print a summary:

```
✅ Post-implementation cleanup complete:
   - SESSION_LOG.md updated
   - ARM-TRACKER.md updated
   - Architecture.md: [changed / untouched]
   - Database Schema: [changed / untouched]
   - Spec archived to /workspaces/arm-app/docs/phase-specs/[TaskName]_COMPLETED_SPEC.md
```

The workspace is now ready for the next Tech Lead session.
