"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type Language = "en" | "es" | "pt" | "pt-BR";
type Preference = "device" | Language;
const STORAGE_KEY = "kommee.interface-language.v1";

const labels: Record<string, [string, string, string?]> = {
  "Mobile app": ["Aplicación móvil","Aplicação móvel","Aplicativo móvel"],
  "Install Kommee": ["Instalar Kommee","Instalar Kommee","Instalar Kommee"],
  "Add Kommee to the home screen so it opens like a kitchen app.": ["Añade Kommee a la pantalla de inicio para abrirlo como una aplicación.","Adicione o Kommee ao ecrã inicial para o abrir como uma aplicação.","Adicione o Kommee à tela inicial para abri-lo como um aplicativo."],
  "Install app": ["Instalar aplicación","Instalar aplicação","Instalar aplicativo"],
  "Installing…": ["Instalando…","A instalar…","Instalando…"],
  "Kommee is installed on this device": ["Kommee está instalado en este dispositivo","O Kommee está instalado neste dispositivo","O Kommee está instalado neste dispositivo"],
  "In Safari, tap Share, then Add to Home Screen.": ["En Safari, toca Compartir y luego Añadir a pantalla de inicio.","No Safari, toque em Partilhar e depois em Adicionar ao ecrã principal.","No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início."],
  "In Chrome, open the ⋮ menu and choose Install app or Add to Home screen. If that option is not shown yet, reload this page once and try again.": ["En Chrome, abre el menú ⋮ y selecciona Instalar aplicación o Añadir a pantalla de inicio. Si no aparece, recarga la página e inténtalo de nuevo.","No Chrome, abra o menu ⋮ e escolha Instalar aplicação ou Adicionar ao ecrã principal. Se a opção não aparecer, recarregue a página e tente novamente.","No Chrome, abra o menu ⋮ e escolha Instalar aplicativo ou Adicionar à tela inicial. Se a opção não aparecer, recarregue a página e tente novamente."],
  "Purchasing": ["Compras","Compras","Compras"],
  "Order delivery": ["Envío de pedidos","Envio de encomendas","Envio de pedidos"],
  "Save settings": ["Guardar configuración","Guardar definições","Salvar configurações"],
  "Settings saved.": ["Configuración guardada.","Definições guardadas.","Configurações salvas."],
  "Organisation name": ["Nombre de la organización","Nome da organização","Nome da organização"],
  "Internal order emails": ["Correos internos de pedidos","E-mails internos de encomendas","E-mails internos de pedidos"],
  "Copies are sent to these contacts when an order is placed.": ["Se envían copias a estos contactos al realizar un pedido.","São enviadas cópias a estes contactos quando é efetuada uma encomenda.","Cópias são enviadas a esses contatos quando um pedido é feito."],
  "Internal order email": ["Correo interno de pedidos","E-mail interno de encomendas","E-mail interno de pedidos"],
  "Remove": ["Eliminar","Remover","Remover"],
  "Add contact email": ["Añadir correo de contacto","Adicionar e-mail de contacto","Adicionar e-mail de contato"],
  "Send order confirmation internally": ["Enviar confirmación de pedido internamente","Enviar confirmação de encomenda internamente","Enviar confirmação de pedido internamente"],
  "Send order directly to supplier": ["Enviar pedido directamente al proveedor","Enviar encomenda diretamente ao fornecedor","Enviar pedido diretamente ao fornecedor"],
  "Include purchase order PDF": ["Incluir PDF de la orden de compra","Incluir PDF da ordem de compra","Incluir PDF do pedido de compra"],
  "Include delivery notes": ["Incluir notas de entrega","Incluir notas de entrega","Incluir observações de entrega"],
  "People & access": ["Personal y acceso","Equipa e acessos","Equipe e acessos"],
  "People": ["Personal","Equipa","Equipe"],
  "Rotas": ["Turnos","Horários","Escalas"],
  "Team": ["Equipo","Equipa","Equipe"],
  "Invite staff, choose their role and control site access without sharing logins.": ["Invita al personal, asigna funciones y controla el acceso a los locales sin compartir credenciales.","Convide colaboradores, atribua funções e controle o acesso aos locais sem partilhar credenciais.","Convide funcionários, atribua funções e controle o acesso aos locais sem compartilhar credenciais."],
  "Refresh": ["Actualizar","Atualizar","Atualizar"],
  "Loading team…": ["Cargando equipo…","A carregar equipa…","Carregando equipe…"],
  "Team management is available to restaurant owners and admins.": ["La gestión del equipo está disponible para propietarios y administradores del restaurante.","A gestão da equipa está disponível para proprietários e administradores do restaurante.","A gestão da equipe está disponível para proprietários e administradores do restaurante."],
  "Team member": ["Miembro del equipo","Membro da equipa","Membro da equipe"],
  "Organisation role": ["Rol en la organización","Função na organização","Função na organização"],
  "Site": ["Local","Local","Unidade"],
  "Site role": ["Rol en el local","Função no local","Função na unidade"],
  "Owner": ["Propietario","Proprietário","Proprietário"],
  "Admin": ["Administrador","Administrador","Administrador"],
  "Member": ["Miembro","Membro","Membro"],
  "Manager": ["Gerente","Gerente","Gerente"],
  "Chef": ["Chef","Chef","Chef"],
  "Viewer": ["Solo lectura","Consulta","Somente leitura"],
  "Save": ["Guardar","Guardar","Salvar"],
  "Name": ["Nombre","Nome","Nome"],
  "Chef name": ["Nombre del chef","Nome do chef","Nome do chef"],
  "Email": ["Correo electrónico","E-mail","E-mail"],
  "Kitchen role": ["Rol en cocina","Função na cozinha","Função na cozinha"],
  "Sending…": ["Enviando…","A enviar…","Enviando…"],
  "Invite": ["Invitar","Convidar","Convidar"],
  "Developer tools": ["Herramientas de desarrollo","Ferramentas de desenvolvimento","Ferramentas de desenvolvimento"],
  "Demonstration login": ["Acceso de demostración","Acesso de demonstração","Acesso de demonstração"],
  "Set up a separate, sample-only Kommee account for Google Play reviewers.": ["Configura una cuenta de Kommee separada, con datos ficticios, para los revisores de Google Play.","Configure uma conta Kommee separada, com dados fictícios, para os revisores do Google Play.","Configure uma conta Kommee separada, com dados fictícios, para os avaliadores do Google Play."],
  "Set up demo": ["Configurar demostración","Configurar demonstração","Configurar demonstração"],
  "Could not load the team.": ["No se pudo cargar el equipo.","Não foi possível carregar a equipa.","Não foi possível carregar a equipe."],
  "Could not add this team member.": ["No se pudo añadir este miembro.","Não foi possível adicionar este membro.","Não foi possível adicionar este membro."],
  "Team access added.": ["Acceso al equipo añadido.","Acesso à equipa adicionado.","Acesso à equipe adicionado."],
  "Invitation sent.": ["Invitación enviada.","Convite enviado.","Convite enviado."],
  "Could not update access.": ["No se pudo actualizar el acceso.","Não foi possível atualizar o acesso.","Não foi possível atualizar o acesso."],
  "Could not remove access.": ["No se pudo eliminar el acceso.","Não foi possível remover o acesso.","Não foi possível remover o acesso."],
  "Team member removed.": ["Miembro del equipo eliminado.","Membro da equipa removido.","Membro da equipe removido."],
  "Home": ["Inicio", "Início"],
  "Dashboard": ["Inicio", "Painel"],
  "Orders": ["Pedidos", "Pedidos"],
  "Invoices": ["Facturas", "Faturas"],
  "Stock": ["Inventario","Stock","Estoque"],
  "Recipes": ["Recetas", "Receitas"],
  "Menu": ["Menú", "Menu"],
  "Restaurants": ["Restaurantes", "Restaurantes"],
  "Suppliers": ["Proveedores", "Fornecedores"],
  "Ingredients": ["Ingredientes", "Ingredientes"],
  "Reports": ["Informes", "Relatórios"],
  "Compliance": ["Cumplimiento", "Conformidade"],
  "Insights": ["Análisis", "Análises"],
  "Settings": ["Configuración","Definições","Configurações"],
  "Account": ["Cuenta", "Conta"],
  "More": ["Más", "Mais"],
  "Log out": ["Cerrar sesión","Terminar sessão","Sair"],
  "Signing out…": ["Cerrando sesión…","A terminar sessão…","Saindo…"],
  "Your kitchen’s right hand.": ["La mano derecha de tu cocina.", "O braço direito da sua cozinha."],
  "Loading restaurant…": ["Cargando restaurante…","A carregar restaurante…","Carregando restaurante…"],
  "Loading workspace…": ["Cargando espacio de trabajo…","A carregar espaço de trabalho…","Carregando espaço de trabalho…"],
  "No restaurant selected": ["Ningún restaurante seleccionado", "Nenhum restaurante selecionado"],
  "Kitchen workspace": ["Espacio de cocina", "Espaço de cozinha"],
  "Settings, account and tools": ["Configuración, cuenta y herramientas","Definições, conta e ferramentas","Configurações, conta e ferramentas"],
  "Active restaurant or site": ["Restaurante o local activo", "Restaurante ou local ativo"],
  "Main navigation": ["Navegación principal", "Navegação principal"],
  "More tools and settings": ["Más herramientas y configuración","Mais ferramentas e definições","Mais ferramentas e configurações"],
  "Open settings, account and more navigation": ["Abrir configuración, cuenta y más opciones","Abrir definições, conta e mais opções","Abrir configurações, conta e mais opções"],
  "Kommee welcome page": ["Página de bienvenida de Kommee", "Página de boas-vindas da Kommee"],
  "Language": ["Idioma", "Idioma"],
  "App language": ["Idioma de la aplicación","Idioma da aplicação","Idioma do aplicativo"],
  "Preferences": ["Preferencias", "Preferências"],
  "Use device language": ["Usar el idioma del dispositivo", "Usar o idioma do dispositivo"],
  "Choose your preferred interface language. This does not change your restaurant currency.": ["Elige el idioma de la interfaz. No cambia la moneda de tu restaurante.","Escolha o idioma da interface. Isto não altera a moeda do seu restaurante.","Escolha o idioma da interface. Isso não altera a moeda do seu restaurante."],
  "Some screens are not yet translated.": ["Algunas pantallas aún no están traducidas.","Alguns ecrãs ainda não estão traduzidos.","Algumas telas ainda não foram traduzidas."],
  "Workspace": ["Espacio de trabajo", "Espaço de trabalho"],
  "Manage this restaurant workspace.": ["Gestiona el espacio de este restaurante.","Faça a gestão do espaço deste restaurante.","Gerencie o espaço de trabalho deste restaurante."],
};

function resolveDeviceLanguage(): Language {
  for (const locale of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const normalised = locale?.toLowerCase().replace(/_/g, "-");
    if (normalised === "pt-br" || normalised?.startsWith("pt-br-")) return "pt-BR";
    const code = normalised?.split("-")[0];
    if (code === "en" || code === "es" || code === "pt") return code;
  }
  return "en";
}
function isPreference(value: unknown): value is Preference {
  return value === "device" || value === "en" || value === "es" || value === "pt" || value === "pt-BR";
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
    if (language === "en") return label;
    const entry = labels[label];
    return (language === "pt-BR" ? entry?.[2] ?? entry?.[1] : entry?.[language === "es" ? 0 : 1]) ?? label;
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
      <label className="settings-field" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8, alignItems: "start" }}>
        <span>{t("Language")}</span>
        <select style={{ width: "100%", minWidth: 0, maxWidth: "100%", boxSizing: "border-box" }} value={preference} onChange={event => {
          if (isPreference(event.target.value)) setPreference(event.target.value);
        }}>
          <option value="device">{t("Use device language")}</option>
          <option value="en" lang="en">English</option>
          <option value="es" lang="es">Español</option>
          <option value="pt" lang="pt-PT">Português (Portugal)</option>
          <option value="pt-BR" lang="pt-BR">Português (Brasil)</option>
        </select>
      </label>
      <p className="muted-text">{t("Some screens are not yet translated.")}</p>
    </section>
  );
}
