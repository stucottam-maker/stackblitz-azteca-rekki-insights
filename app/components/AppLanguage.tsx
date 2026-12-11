"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type Language = "en" | "es" | "pt";
type Preference = "device" | Language;
const STORAGE_KEY = "kommee.interface-language.v1";

const labels: Record<string, [string, string]> = {
  "Home": ["Inicio", "Início"],
  "Dashboard": ["Inicio", "Painel"],
  "Orders": ["Pedidos", "Pedidos"],
  "Invoices": ["Facturas", "Faturas"],
  "Stock": ["Inventario", "Stock"],
  "Recipes": ["Recetas", "Receitas"],
  "Menu": ["Menú", "Menu"],
  "Restaurants": ["Restaurantes", "Restaurantes"],
  "Suppliers": ["Proveedores", "Fornecedores"],
  "Ingredients": ["Ingredientes", "Ingredientes"],
  "Reports": ["Informes", "Relatórios"],
  "Compliance": ["Cumplimiento", "Conformidade"],
  "Insights": ["Análisis", "Análises"],
  "Settings": ["Configuración", "Definições"],
  "Account": ["Cuenta", "Conta"],
  "More": ["Más", "Mais"],
  "Log out": ["Cerrar sesión", "Terminar sessão"],
  "Signing out…": ["Cerrando sesión…", "A terminar sessão…"],
  "Your kitchen’s right hand.": ["La mano derecha de tu cocina.", "O braço direito da sua cozinha."],
  "Loading restaurant…": ["Cargando restaurante…", "A carregar restaurante…"],
  "Loading workspace…": ["Cargando espacio de trabajo…", "A carregar espaço de trabalho…"],
  "No restaurant selected": ["Ningún restaurante seleccionado", "Nenhum restaurante selecionado"],
  "Kitchen workspace": ["Espacio de cocina", "Espaço de cozinha"],
  "Settings, account and tools": ["Configuración, cuenta y herramientas", "Definições, conta e ferramentas"],
  "Active restaurant or site": ["Restaurante o local activo", "Restaurante ou local ativo"],
  "Main navigation": ["Navegación principal", "Navegação principal"],
  "More tools and settings": ["Más herramientas y configuración", "Mais ferramentas e definições"],
  "Open settings, account and more navigation": ["Abrir configuración, cuenta y más opciones", "Abrir definições, conta e mais opções"],
  "Kommee welcome page": ["Página de bienvenida de Kommee", "Página de boas-vindas da Kommee"],
  "Language": ["Idioma", "Idioma"],
  "App language": ["Idioma de la aplicación", "Idioma da aplicação"],
  "Preferences": ["Preferencias", "Preferências"],
  "Use device language": ["Usar el idioma del dispositivo", "Usar o idioma do dispositivo"],
  "Choose your preferred interface language. This does not change your restaurant currency.": ["Elige el idioma de la interfaz. No cambia la moneda de tu restaurante.", "Escolha o idioma da interface. Isto não altera a moeda do seu restaurante."],
  "Some screens are not yet translated.": ["Algunas pantallas aún no están traducidas.", "Alguns ecrãs ainda não estão traduzidos."],
  "Workspace": ["Espacio de trabajo", "Espaço de trabalho"],
  "Manage this restaurant workspace.": ["Gestiona el espacio de este restaurante.", "Faça a gestão do espaço deste restaurante."],
};

function resolveDeviceLanguage(): Language {
  for (const locale of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const code = locale?.toLowerCase().split("-")[0];
    if (code === "en" || code === "es" || code === "pt") return code;
  }
  return "en";
}
function isPreference(value: unknown): value is Preference {
  return value === "device" || value === "en" || value === "es" || value === "pt";
}

type ContextValue = {
  preference: Preference;
  language: Language;
  setPreference: (value: Preference) => void;
  t: (label: string) => string;
};
const LanguageContext = createContext<ContextValue>({
  preference: "device", language: "en", setPreference: () => {}, t: label => label,
});

export function AppLanguageProvider({ children }: { children: ReactNode }) {
  const [preference, updatePreference] = useState<Preference>("device");
  const [device, setDevice] = useState<Language>("en");

  useEffect(() => {
    function refresh() {
      setDevice(resolveDeviceLanguage());
    }
    function load() {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        updatePreference(isPreference(saved) ? saved : "device");
      } catch { /* The app remains usable if storage is disabled. */ }
    }
    function sync(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null) load();
    }
    load();
    refresh();
    window.addEventListener("languagechange", refresh);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("languagechange", refresh);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const language = preference === "device" ? device : preference;
  function setPreference(value: Preference) {
    if (!isPreference(value)) return;
    updatePreference(value);
    try { localStorage.setItem(STORAGE_KEY, value); } catch { /* Session preference still works. */ }
  }
  function t(label: string) {
    return language === "en" ? label : labels[label]?.[language === "es" ? 0 : 1] ?? label;
  }
  return <LanguageContext.Provider value={{ preference, language, setPreference, t }}>{children}</LanguageContext.Provider>;
}

export function useAppLanguage() { return useContext(LanguageContext); }

export function LanguageSettings() {
  const { preference, language, setPreference, t } = useAppLanguage();
  return (
    <section className="panel" data-kommee-language-ui="" lang={language} style={{ marginBottom: 16 }}>
      <div className="panel-header">
        <div>
          <p className="panel-kicker">{t("Preferences")}</p>
          <h2>{t("App language")}</h2>
          <p className="muted-text">{t("Choose your preferred interface language. This does not change your restaurant currency.")}</p>
        </div>
      </div>
      <label className="settings-field">
        <span>{t("Language")}</span>
        <select value={preference} onChange={event => {
          if (isPreference(event.target.value)) setPreference(event.target.value);
        }}>
          <option value="device">{t("Use device language")}</option>
          <option value="en" lang="en">English</option>
          <option value="es" lang="es">Español</option>
          <option value="pt" lang="pt">Português</option>
        </select>
      </label>
      <p className="muted-text">{t("Some screens are not yet translated.")}</p>
    </section>
  );
}
