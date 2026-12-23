"use client";

import { useActionState } from "react";
import { CheckCircle2, ListTodo, RotateCcw } from "lucide-react";
import { createTaskAction, updateTaskStatusAction } from "@/actions/operations";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import type { DashboardTask } from "@/lib/dashboard/queries";
import { cn, formatDate } from "@/lib/utils";

function TaskToggleForm({ businessId, task }: { businessId: string; task: DashboardTask }) {
  const [state, formAction] = useActionState(updateTaskStatusAction, initialFormState);
  const completed = task.status === "completed";
  return (
    <form action={formAction}>
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="taskId" value={task.id} />
      <input type="hidden" name="status" value={completed ? "pending" : "completed"} />
      <SubmitButton
        variant="ghost"
        size="sm"
        className="h-8 px-2"
        pendingText="…"
        aria-label={completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
      >
        {completed ? (
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
        ) : (
          <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
        )}
        {completed ? "Reopen" : "Complete"}
      </SubmitButton>
      {state.status === "error" && state.message ? (
        <span className="sr-only" role="alert">
          {state.message}
        </span>
      ) : null}
    </form>
  );
}

export function TaskPanel({ businessId, tasks }: { businessId: string; tasks: DashboardTask[] }) {
  const [state, formAction] = useActionState(createTaskAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <div className="space-y-4">
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not add task">
          {state.message}
        </Alert>
      ) : null}
      <form action={formAction} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
        <input type="hidden" name="businessId" value={businessId} />
        <div className="flex items-center gap-2 text-sm font-semibold text-navy-900">
          <ListTodo aria-hidden="true" className="h-4 w-4 text-brand-600" />
          Add a pending task
        </div>
        <Field label="Title" htmlFor="task-title" error={errors.title}>
          <Input id="task-title" name="title" maxLength={200} required placeholder="e.g. Call supplier about restock" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Due date" htmlFor="task-due" error={errors.dueDate} optional>
            <Input id="task-due" name="dueDate" type="date" />
          </Field>
          <Field label="Priority" htmlFor="task-priority" error={errors.priority}>
            <Select id="task-priority" name="priority" defaultValue="normal">
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </Select>
          </Field>
        </div>
        <Field label="Description" htmlFor="task-description" error={errors.description} optional>
          <Textarea id="task-description" name="description" rows={2} maxLength={2000} />
        </Field>
        <SubmitButton size="sm" pendingText="Adding…">
          Add task
        </SubmitButton>
      </form>

      {tasks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
          No tasks yet. Add a task to track follow-ups for this business.
        </p>
      ) : (
        <ul className="space-y-2">
          {tasks.map((task) => {
            const completed = task.status === "completed";
            return (
              <li
                key={task.id}
                className={cn(
                  "flex flex-wrap items-start justify-between gap-3 rounded-xl border px-3 py-2.5",
                  completed ? "border-slate-200 bg-slate-50" : "border-slate-200 bg-white",
                )}
              >
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      "text-sm font-medium",
                      completed ? "text-slate-400 line-through" : "text-navy-900",
                    )}
                  >
                    {task.title}
                  </p>
                  {task.description ? (
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{task.description}</p>
                  ) : null}
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 font-semibold capitalize",
                        task.priority === "high"
                          ? "bg-red-50 text-red-700"
                          : task.priority === "low"
                            ? "bg-slate-100 text-slate-600"
                            : "bg-brand-50 text-brand-700",
                      )}
                    >
                      {task.priority}
                    </span>
                    {task.dueDate ? <span>Due {formatDate(task.dueDate)}</span> : <span>No due date</span>}
                    <span>{completed ? "Completed" : "Pending"}</span>
                  </p>
                </div>
                <TaskToggleForm businessId={businessId} task={task} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
