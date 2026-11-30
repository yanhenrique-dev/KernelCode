import { useCallback, useState } from "react";
import {
  loadFavoriteModels,
  saveFavoriteModels,
  toggleFavoriteModels,
} from "../model/models";

/**
 * Favorites state shared by the session picker and model menus. Every
 * toggle persists immediately, so both surfaces read the same list.
 */
export function useModelFavorites(): {
  favorites: string[];
  toggleFavorite: (id: string) => void;
  reloadFavorites: () => void;
} {
  const [favorites, setFavorites] = useState<string[]>(loadFavoriteModels);
  const toggleFavorite = useCallback((id: string) => {
    setFavorites((previous) => {
      const next = toggleFavoriteModels(previous, id);
      saveFavoriteModels(next);
      return next;
    });
  }, []);
  const reloadFavorites = useCallback(
    () => setFavorites(loadFavoriteModels()),
    [],
  );
  return { favorites, toggleFavorite, reloadFavorites };
}
