import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import logo from "../HtsIt-logo1.png";
import { LanguageSwitcher } from "../i18n/LanguageSwitcher";
import { joinRoomApi, RoomApiError } from "../multiplayer/api";
import { isValidRoomCode, normalizeRoomCode } from "../multiplayer/protocol";
import { unlockAudio } from "../multiplayer/sound";
import {
  loadRoomCredentials,
  loadSavedPlayerName,
  savePlayerName,
  saveRoomCredentials,
} from "../multiplayer/storage";

export function JoinScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ code?: string }>();
  const initialCode = params.code ? normalizeRoomCode(params.code) : "";

  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState(loadSavedPlayerName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalized = normalizeRoomCode(code);
  const existing = isValidRoomCode(normalized) ? loadRoomCredentials(normalized) : null;

  const translateApiError = (err: unknown): string => {
    if (err instanceof RoomApiError) {
      switch (err.code) {
        case "ROOM_NOT_FOUND":
          return t("join.errors.notFound");
        case "GAME_ALREADY_STARTED":
          return t("join.errors.alreadyStarted");
        case "ROOM_FULL":
          return t("join.errors.full");
        case "NAME_TAKEN":
          return t("join.errors.nameTaken");
        case "INVALID_NAME":
          return t("join.errors.invalidName");
        case "INVALID_ROOM_CODE":
          return t("join.errors.invalidCode");
        default:
          return err.message;
      }
    }
    return err instanceof Error ? err.message : String(err);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    unlockAudio();
    if (!isValidRoomCode(normalized)) {
      setError(t("join.errors.invalidCode"));
      return;
    }
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t("join.errors.invalidName"));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await joinRoomApi(normalized, trimmedName);
      savePlayerName(trimmedName);
      saveRoomCredentials(res.roomCode, {
        role: "player",
        playerId: res.playerId,
        token: res.token,
      });
      navigate(`/room/${res.roomCode}`, { replace: true });
    } catch (err) {
      setError(translateApiError(err));
      setBusy(false);
    }
  };

  return (
    <div className="setup join-page">
      <header className="setup-hero">
        <div className="setup-toolbar">
          <button type="button" className="ghost" onClick={() => navigate("/setup")}>
            {t("settingsPage.back")}
          </button>
          <LanguageSwitcher />
        </div>
        <h1>
          <img className="hero-logo" src={logo} alt={t("app.name")} />
        </h1>
        <p>{t("join.subtitle")}</p>
      </header>

      {existing && (
        <section className="panel resume">
          <div>
            <strong>{t("join.existingTitle", { code: normalized })}</strong>
            <span>{t("join.existingHint")}</span>
          </div>
          <div className="actions">
            <button
              type="button"
              className="primary"
              onClick={() => {
                unlockAudio();
                navigate(`/room/${normalized}`);
              }}
            >
              {t("join.rejoin")}
            </button>
          </div>
        </section>
      )}

      {error && (
        <div className="notice" role="alert">
          <span>{error}</span>
          <button type="button" className="ghost" onClick={() => setError(null)}>
            ✕
          </button>
        </div>
      )}

      <form className="panel" onSubmit={handleSubmit}>
        <h2>{t("join.heading")}</h2>
        <div className="join-fields">
          <label>
            {t("join.codeLabel")}
            <input
              type="text"
              className="code-input"
              value={code}
              onChange={(e) => setCode(normalizeRoomCode(e.target.value))}
              maxLength={6}
              placeholder="K7M2PX"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              autoFocus={!initialCode}
            />
          </label>
          <label>
            {t("join.nameLabel")}
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={24}
              placeholder={t("join.namePlaceholder")}
              autoFocus={!!initialCode}
            />
          </label>
        </div>
        <div className="actions center">
          <button type="submit" className="primary big" disabled={busy}>
            {busy ? t("join.joining") : t("join.submit")}
          </button>
        </div>
      </form>
    </div>
  );
}
