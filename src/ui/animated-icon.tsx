import type { LucideIcon } from 'lucide-react';

/**
 * Ícone animado local: mesma geometria Lucide do mapeamento
 * lucide-animated (MIT) documentado no Figma, com animação curta
 * própria em CSS (`.pg-icon-anim` em studio-tools.css) disparada pelo
 * hover/foco do botão ou link pai. Sem dependência nova; quem não tem
 * versão animada mapeada usa `anim="none"` e fica estático.
 * Reduced motion (sistema ou preferência) desliga a animação no CSS.
 */
export type IconAnim = 'lift' | 'tilt' | 'zoom' | 'slide' | 'none';

export function AnimatedIcon({
  icon: Icon,
  size = 18,
  anim = 'lift',
  className,
}: {
  icon: LucideIcon;
  size?: number;
  anim?: IconAnim;
  className?: string;
}) {
  return (
    <span
      className={className ? `pg-icon-anim ${className}` : 'pg-icon-anim'}
      data-anim={anim}
      aria-hidden="true"
    >
      <Icon size={size} aria-hidden="true" />
    </span>
  );
}
