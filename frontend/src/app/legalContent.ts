import { CONTACT_EMAIL } from "../features/shell/siteLinks";

export type LegalKind = "terms" | "privacy";
type Section = { heading: string; paragraphs: string[] };
type Content = { updated: string; sections: Section[] };

/** Legal copy per language; long prose lives here instead of the one-key-per-string catalogs. */
export const legalContent: Record<"en" | "es", Record<LegalKind, Content>> = {
  en: {
    terms: {
      updated: "13 December 2026",
      sections: [
        { heading: "1. About the service", paragraphs: [
          "LALIGA Fantasy Builder is an **independent tool** that helps you manage your LaLiga Fantasy team: lineups, market, players and automatic market rules. It is **not affiliated with, endorsed by or sponsored by LaLiga**, its clubs or any data provider.",
        ] },
        { heading: "2. Your account", paragraphs: [
          "You need an account to use most features. **Keep your credentials safe** and give accurate information. You are responsible for what happens under your account.",
          "You can link your LaLiga account to let the app read your Fantasy data. You must be allowed to use that account and to comply with LaLiga’s own terms.",
        ] },
        { heading: "3. Actions on your team", paragraphs: [
          "The app **only changes your Fantasy team when you confirm it**. When you arm an **automatic market rule**, you confirm the write that rule names, and the worker may perform it for you without asking again until the rule ends or you remove it.",
          "Market values, forecasts and suggestions **are informational**. We do not guarantee that they are correct, complete or up to date, and the result of any decision is yours.",
        ] },
        { heading: "4. Acceptable use", paragraphs: [
          "Do not abuse the service: no automated access beyond the app itself, no attempts to break its security, no use of another person’s account, and no actions that breach LaLiga’s terms.",
        ] },
        { heading: "5. Availability and liability", paragraphs: [
          "The service is **provided as is** and may change, stop or fail at any time, including when LaLiga or another source changes or becomes unavailable. To the extent the law allows, we are not liable for losses derived from using it, including missed or mistaken market operations.",
        ] },
        { heading: "6. Changes and contact", paragraphs: [
          `We may update these terms; the date above shows the latest version, and continuing to use the app means you accept it. Questions: ${CONTACT_EMAIL}.`,
        ] },
      ],
    },
    privacy: {
      updated: "13 December 2026",
      sections: [
        { heading: "1. What we collect", paragraphs: [
          "**Account data:** name, username, email and, if you sign in with Google, Facebook or Apple, the identifier and basic profile that provider shares.",
          "**LaLiga connection:** when you link your LaLiga account we store the access credentials it returns, **sealed in a private vault**. They are **never sent to your browser**.",
          "**App data:** your auto-market rules and their history, favourite players, alerts and notifications.",
          "**Security data:** the IP address and browser of each session.",
        ] },
        { heading: "2. How we use it", paragraphs: [
          "To sign you in, read and, when you confirm it, update your Fantasy team, run the rules you armed, and keep the service secure and working. We **do not sell your data** or use it for advertising.",
        ] },
        { heading: "3. Cookies and local storage", paragraphs: [
          "We use a **session cookie** to keep you signed in. Your language, theme, favourites and other display preferences are kept in your browser’s storage. We **do not use advertising or tracking cookies**.",
        ] },
        { heading: "4. Who receives data", paragraphs: [
          "LaLiga receives the requests needed to show and manage your team. Sign-in providers receive what is needed to authenticate you. **Google Cloud** hosts the app and its data, which may be on servers **in the United States**, and **Resend** delivers our emails.",
          "If AI lineup explanations are enabled, **OpenAI** receives the players and scores of the proposed lineups, without your name, email or account.",
          "Operational logs and traces also go to Google Cloud and **never include passwords, tokens or request contents**.",
        ] },
        { heading: "5. Retention and your rights", paragraphs: [
          "We keep your data while your account exists. You can correct your details and **delete your account from the account page**, which removes your sign-in, your LaLiga connection, your favourites and your alerts. Write to us to also erase your auto-market rules and their history. Backup copies are deleted within **about three weeks**.",
          "You can write to us to **access, correct or delete your data** and to exercise your other rights under the GDPR. You can also complain to your data protection authority.",
        ] },
        { heading: "6. Controller and contact", paragraphs: [
          `The controller is the author of this app. Contact: ${CONTACT_EMAIL}. We may update this policy; the date above shows the latest version.`,
        ] },
      ],
    },
  },
  es: {
    terms: {
      updated: "13 de diciembre de 2026",
      sections: [
        { heading: "1. Sobre el servicio", paragraphs: [
          "LALIGA Fantasy Builder es una **herramienta independiente** que te ayuda a gestionar tu equipo de LaLiga Fantasy: alineaciones, mercado, jugadores y reglas automáticas de mercado. **No está afiliada, respaldada ni patrocinada por LaLiga**, sus clubes ni ningún proveedor de datos.",
        ] },
        { heading: "2. Tu cuenta", paragraphs: [
          "Necesitas una cuenta para usar la mayoría de funciones. **Protege tus credenciales** y facilita datos veraces. Eres responsable de lo que ocurra con tu cuenta.",
          "Puedes vincular tu cuenta de LaLiga para que la app lea tus datos de Fantasy. Debes tener derecho a usar esa cuenta y cumplir los términos de LaLiga.",
        ] },
        { heading: "3. Acciones sobre tu equipo", paragraphs: [
          "La app **solo modifica tu equipo de Fantasy cuando lo confirmas**. Al armar una **regla automática de mercado** confirmas la operación que nombra, y el proceso puede ejecutarla por ti sin volver a preguntar hasta que la regla termine o la elimines.",
          "Los valores de mercado, previsiones y sugerencias **son informativos**. No garantizamos que sean correctos, completos o actuales, y el resultado de cada decisión es tuyo.",
        ] },
        { heading: "4. Uso aceptable", paragraphs: [
          "No abuses del servicio: nada de accesos automatizados fuera de la propia app, intentos de vulnerar su seguridad, uso de la cuenta de otra persona ni acciones que incumplan los términos de LaLiga.",
        ] },
        { heading: "5. Disponibilidad y responsabilidad", paragraphs: [
          "El servicio **se ofrece tal cual** y puede cambiar, interrumpirse o fallar en cualquier momento, también cuando LaLiga u otra fuente cambie o deje de estar disponible. En la medida que permita la ley, no respondemos de las pérdidas derivadas de su uso, incluidas operaciones de mercado perdidas o erróneas.",
        ] },
        { heading: "6. Cambios y contacto", paragraphs: [
          `Podemos actualizar estos términos; la fecha de arriba indica la última versión y seguir usando la app implica que la aceptas. Consultas: ${CONTACT_EMAIL}.`,
        ] },
      ],
    },
    privacy: {
      updated: "13 de diciembre de 2026",
      sections: [
        { heading: "1. Qué datos recogemos", paragraphs: [
          "**Datos de cuenta:** nombre, usuario, correo y, si accedes con Google, Facebook o Apple, el identificador y el perfil básico que comparte ese proveedor.",
          "**Conexión con LaLiga:** al vincular tu cuenta guardamos las credenciales de acceso que devuelve, **selladas en una bóveda privada**. **Nunca se envían a tu navegador**.",
          "**Datos de la app:** tus reglas de mercado automático y su historial, jugadores favoritos, alertas y notificaciones.",
          "**Datos de seguridad:** la dirección IP y el navegador de cada sesión.",
        ] },
        { heading: "2. Para qué los usamos", paragraphs: [
          "Para iniciar tu sesión, leer y, cuando lo confirmas, modificar tu equipo de Fantasy, ejecutar las reglas que armaste y mantener el servicio seguro y operativo. **No vendemos tus datos** ni los usamos para publicidad.",
        ] },
        { heading: "3. Cookies y almacenamiento local", paragraphs: [
          "Usamos una **cookie de sesión** para mantenerte conectado. El idioma, el tema, los favoritos y otras preferencias de pantalla se guardan en el almacenamiento de tu navegador. **No usamos cookies publicitarias ni de seguimiento**.",
        ] },
        { heading: "4. Quién recibe los datos", paragraphs: [
          "LaLiga recibe las peticiones necesarias para mostrar y gestionar tu equipo. Los proveedores de acceso reciben lo necesario para autenticarte. **Google Cloud** aloja la app y sus datos, que pueden estar en servidores **en Estados Unidos**, y **Resend** entrega nuestros correos.",
          "Si las explicaciones de alineaciones con IA están activadas, **OpenAI** recibe los jugadores y las puntuaciones de las alineaciones propuestas, sin tu nombre, correo ni cuenta.",
          "Los registros y trazas operativos también van a Google Cloud y **nunca incluyen contraseñas, tokens ni el contenido de las peticiones**.",
        ] },
        { heading: "5. Conservación y tus derechos", paragraphs: [
          "Conservamos tus datos mientras exista tu cuenta. Puedes corregir tus datos y **eliminar tu cuenta desde la página de cuenta**, lo que borra tu acceso, tu conexión con LaLiga, tus favoritos y tus alertas. Escríbenos para borrar también tus reglas de mercado automático y su historial. Las copias de seguridad se eliminan en **unas tres semanas**.",
          "Puedes escribirnos para **acceder a tus datos, corregirlos o borrarlos** y para ejercer el resto de tus derechos del RGPD. También puedes reclamar ante tu autoridad de protección de datos.",
        ] },
        { heading: "6. Responsable y contacto", paragraphs: [
          `El responsable es el autor de esta app. Contacto: ${CONTACT_EMAIL}. Podemos actualizar esta política; la fecha de arriba indica la última versión.`,
        ] },
      ],
    },
  },
};
