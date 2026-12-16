/** Whether `to` is the current admin page or one of its sub-pages. */
export function isCurrentAdminPath(pathname: string, to: string): boolean {
  return pathname === to || pathname.startsWith(`${to}/`);
}

/** The page's name in the phone top bar: the deepest nav entry the path is under. */
export function adminSectionTitle(pathname: string): string {
  const titles: [string, string][] = [
    ["/admin/analytics", "Analityka"],
    ["/admin/products", "Rzeczy"],
    ["/admin/categories", "Kategorie"],
    ["/admin/photos", "Zdjęcia"],
    ["/admin/chat-reports", "Zgłoszenia"],
    ["/admin/chat-bans", "Zablokowane konta"],
    ["/admin/users", "Konta"],
    ["/admin/groups", "Grupy"],
    ["/admin/terms", "Terminy"],
    ["/admin/user-scenes", "Sceny użytkowników"],
    ["/admin/points", "Punkty"],
    ["/admin/plans", "Plany kont"],
    ["/admin/settings", "Ustawienia"],
    ["/admin/plugins", "Pluginy"],
  ];
  return titles.find(([to]) => isCurrentAdminPath(pathname, to))?.[1] ?? "Panel admina";
}
