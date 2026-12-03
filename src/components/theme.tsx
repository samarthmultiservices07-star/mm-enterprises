import { useRouterState } from "@tanstack/react-router";
import { Leaf, Moon, Sun } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { getMyTheme, setMyTheme } from "@/lib/mm/api";
import { fromStored, readTheme, THEMES, toStored, writeTheme, type ThemeId } from "@/lib/theme";

const icons = { light: Sun, dark: Moon, "dark-green": Leaf } as const;

const ThemeContext = createContext<{ theme: ThemeId; choose: (id: ThemeId) => void }>({
  theme: "light",
  choose: () => undefined,
});

export function useTheme() {
  return useContext(ThemeContext);
}

function onBooks(pathname: string) {
  return pathname === "/app" || pathname.startsWith("/app/");
}

export function ThemeSync({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const app = onBooks(pathname);
  const [theme, setTheme] = useState<ThemeId>("light");
  const touched = useRef(false);

  useEffect(() => {
    setTheme(readTheme());
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = app ? theme : "light";
    const meta = document.querySelector('meta[name="theme-color"]');
    const color = !app || theme === "light" ? "#ffffff" : theme === "dark" ? "#0a0a0a" : "#071510";
    meta?.setAttribute("content", color);
  }, [app, theme]);

  useEffect(() => {
    if (!app) return;
    let stop = false;
    void getMyTheme()
      .then((result) => {
        if (stop || touched.current || !result.ok) return;
        const next = fromStored(result.data.theme);
        if (!next) return;
        writeTheme(next);
        setTheme(next);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [app]);

  const choose = (id: ThemeId) => {
    touched.current = true;
    writeTheme(id);
    setTheme(id);
    void setMyTheme({ data: { theme: toStored(id) } }).catch(() => undefined);
  };

  return <ThemeContext.Provider value={{ theme, choose }}>{children}</ThemeContext.Provider>;
}

export function ThemeSwitch({ labeled = false }: { labeled?: boolean }) {
  const { theme, choose } = useTheme();
  return (
    <div className={labeled ? "space-y-2" : ""}>
      {labeled ? <p className="text-sm font-medium">Theme</p> : null}
      <div role="radiogroup" aria-label="Theme" className="inline-flex max-w-full flex-wrap rounded-xl border border-line bg-card p-1">
        {THEMES.map((item) => {
          const Icon = icons[item.id];
          const selected = theme === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={item.label}
              title={item.label}
              onClick={() => choose(item.id)}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs sm:px-2.5 sm:text-sm ${selected ? "bg-pine text-on-primary" : "text-muted hover:bg-paper-2 hover:text-ink"}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{labeled ? item.label : item.id === "dark-green" ? "Green" : item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
