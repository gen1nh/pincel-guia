import type { KeyboardEvent } from 'react';

/**
 * Moves keyboard focus across sibling buttons inside a horizontal/grid group
 * with Arrow keys, Home, and End while letting Tab exit the group normally.
 */
export function handleArrowFocus(
  event: KeyboardEvent<HTMLElement>,
  selector = 'button:not([disabled])',
) {
  const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(selector),
  );
  if (!items.length) return;
  const activeIndex = items.findIndex((el) => el === document.activeElement);
  if (activeIndex < 0) return;

  let nextIndex = activeIndex;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    nextIndex = (activeIndex + 1) % items.length;
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    nextIndex = (activeIndex - 1 + items.length) % items.length;
  } else if (event.key === 'Home') {
    nextIndex = 0;
  } else if (event.key === 'End') {
    nextIndex = items.length - 1;
  }

  if (nextIndex !== activeIndex) {
    event.preventDefault();
    items[nextIndex]?.focus();
  }
}
