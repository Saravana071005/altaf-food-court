export function scrollToSection(sectionId) {
  if (!sectionId || typeof document === 'undefined') return false;
  const target = document.getElementById(sectionId);
  if (!target) return false;
  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return true;
}
