import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";

const FIELD =
  "h-10 w-full rounded-xl border-[1.5px] bg-paper pl-10 text-sm md:h-11 md:pl-10.5 md:text-[15px] text-ink outline-none placeholder:text-ink-soft/80 focus:border-focus-ring focus:ring-[3px] focus:ring-primary-soft";

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "type"> & { invalid?: boolean };

function border(invalid?: boolean) {
  return invalid ? "border-danger" : "border-line";
}

/** The email field of the login and register forms, with a mail icon. */
export function EmailInput({ invalid, ...props }: InputProps) {
  return (
    <span className="relative block">
      <Mail
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 md:h-4.5 md:w-4.5 -translate-y-1/2 text-ink-soft"
      />
      <input
        {...props}
        type="email"
        aria-invalid={invalid || undefined}
        className={`${FIELD} pr-4 ${border(invalid)}`}
      />
    </span>
  );
}

/** A password field with a lock icon and a "Pokaż hasło" toggle. */
export function PasswordInput({ invalid, ...props }: InputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="relative block">
      <Lock
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 md:h-4.5 md:w-4.5 -translate-y-1/2 text-ink-soft"
      />
      <input
        {...props}
        type={visible ? "text" : "password"}
        aria-invalid={invalid || undefined}
        className={`${FIELD} pr-11 ${border(invalid)}`}
      />
      <button
        type="button"
        aria-label="Pokaż hasło"
        aria-pressed={visible}
        onClick={() => setVisible((v) => !v)}
        className="absolute top-1/2 right-0.5 flex h-9 w-9 md:h-10 md:w-10 -translate-y-1/2 items-center justify-center rounded-full text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        {visible ? <EyeOff aria-hidden="true" className="h-4.5 w-4.5 md:h-5 md:w-5" /> : <Eye aria-hidden="true" className="h-4.5 w-4.5 md:h-5 md:w-5" />}
      </button>
    </span>
  );
}
