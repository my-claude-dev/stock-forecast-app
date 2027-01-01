import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyCredentials } from "@/lib/auth/credentials";
import { SESSION_COOKIE_NAME, SESSION_DURATION_MS, createSessionToken } from "@/lib/auth/session";

function normalizeRedirectTarget(value: string | undefined): string {
  // Only ever redirect within this app — an open redirect would let a
  // crafted /login?redirectTo= link send a logged-in user somewhere else.
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/";
  }
  return value;
}

async function login(formData: FormData) {
  "use server";

  const username = String(formData.get("username") ?? "");
  const password = String(formData.get("password") ?? "");
  const redirectTo = normalizeRedirectTarget(String(formData.get("redirectTo") ?? ""));

  const secret = process.env.SESSION_SECRET;
  if (!secret || !verifyCredentials(username, password)) {
    redirect(`/login?error=1&redirectTo=${encodeURIComponent(redirectTo)}`);
  }

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, createSessionToken(secret), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DURATION_MS / 1000,
  });

  redirect(redirectTo);
}

export default async function LoginPage(props: PageProps<"/login">) {
  const searchParams = await props.searchParams;
  const redirectTo = normalizeRedirectTarget(
    typeof searchParams.redirectTo === "string" ? searchParams.redirectTo : undefined,
  );
  const hasError = searchParams.error === "1";

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-zinc-50 px-6 py-12 dark:bg-black">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">
        株価予測アプリ ログイン
      </h1>

      <form action={login} className="flex w-full max-w-xs flex-col gap-3">
        <input type="hidden" name="redirectTo" value={redirectTo} />

        <label className="flex flex-col gap-1 text-sm text-zinc-600 dark:text-zinc-400">
          ユーザー名
          <input
            name="username"
            autoComplete="username"
            required
            autoFocus
            className="rounded border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm text-zinc-600 dark:text-zinc-400">
          パスワード
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            className="rounded border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50"
          />
        </label>

        <button
          type="submit"
          className="mt-2 rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          ログイン
        </button>

        {hasError && (
          <p className="text-xs text-red-600 dark:text-red-400">
            ユーザー名またはパスワードが正しくありません。
          </p>
        )}
      </form>
    </main>
  );
}
