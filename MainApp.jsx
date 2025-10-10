import { jsxDEV } from "react/jsx-dev-runtime";
import React, { useState, useEffect, useCallback } from "react";
import JSZip from "jszip";
import { room, wsChat, wsImageGen } from "./services/websim.js";
import SplashPage from "./components/SplashPage.jsx";
import TutorialPage from "./components/TutorialPage.jsx";
import ProgressHUD from "./components/ProgressHUD.jsx";
import { nanoBananaVisualPrompt } from "./prompts/nanoBanana.js";
import { buildCharacterSpec, uuidv4 } from "./helpers/characters.js";
function MainApp() {
  const [movieTitle, setMovieTitle] = useState("");
  const [plot, setPlot] = useState("");
  const [genreIdea, setGenreIdea] = useState("");
  const [eraSetting, setEraSetting] = useState("");
  const [photoStyle, setPhotoStyle] = useState("cinematic");
  const [minutesToExtract, setMinutesToExtract] = useState(5);
  const [minutes, setMinutes] = useState([]);
  const [finalScript, setFinalScript] = useState("");
  const [loading, setLoading] = useState(false);
  const [characterLoading, setCharacterLoading] = useState(false);
  const [scriptLoading, setScriptLoading] = useState(false);
  const [minuteLoading, setMinuteLoading] = useState(false);
  const [currentMinute, setCurrentMinute] = useState(0);
  const [characterProfiles, setCharacterProfiles] = useState([]);
  const [extrasProfiles, setExtrasProfiles] = useState([]);
  const [step, setStep] = useState(1);
  const [imageBlobs, setImageBlobs] = useState(/* @__PURE__ */ new Map());
  const [regeneratingShot, setRegeneratingShot] = useState(null);
  const [regeneratingCharacter, setRegeneratingCharacter] = useState(null);
  const [generatingAvatar, setGeneratingAvatar] = useState(null);
  const [avatarQueue, setAvatarQueue] = useState([]);
  const [sceneRefs, setSceneRefs] = useState({});
  const [progress, setProgress] = useState({ visible: false, percent: 0, message: "" });
  const showProgress = (message, percent = 0) => setProgress({ visible: true, percent, message });
  const hideProgress = (delay = 1200) => setTimeout(() => setProgress((p) => ({ ...p, visible: false })), delay);
  const saveProjectState = useCallback(async (currentState) => {
    const id = currentState.movieTitle.replace(/\\s+/g, "_").toLowerCase();
    if (!id) return;
    await room.collection("project").upsert({ id, ...currentState });
  }, []);
  useEffect(() => {
    const currentState = { movieTitle, plot, genreIdea, eraSetting, photoStyle, minutesToExtract, characterProfiles, extrasProfiles, finalScript };
    if (currentState.movieTitle) saveProjectState(currentState);
  }, [characterProfiles, extrasProfiles, finalScript, movieTitle, plot, genreIdea, eraSetting, photoStyle, minutesToExtract, saveProjectState]);
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!movieTitle) {
        setPlot("");
        setGenreIdea("");
        setEraSetting("");
        setPhotoStyle("cinematic");
        setMinutesToExtract(5);
        setCharacterProfiles([]);
        setFinalScript("");
        setMinutes([]);
        setStep(1);
        return;
      }
      const id = movieTitle.replace(/\\s+/g, "_").toLowerCase();
      const projects = await room.collection("project").filter({ id }).getList();
      if (projects.length > 0) {
        const p = projects[0];
        setPlot(p.plot || "");
        setGenreIdea(p.genreIdea || "");
        setEraSetting(p.eraSetting || "");
        setPhotoStyle(p.photoStyle || "cinematic");
        setMinutesToExtract(p.minutesToExtract || 5);
        const loadedProfiles = p.characterProfiles || [];
        setCharacterProfiles(loadedProfiles);
        setExtrasProfiles(p.extrasProfiles || []);
        setFinalScript(p.finalScript || "");
        if (p.finalScript) setStep(4);
        else if (loadedProfiles.length > 0) setStep(3);
        else if (p.plot) setStep(2);
        else setStep(1);
        showProgress(`Project "${p.movieTitle}" loaded.`, 100);
        hideProgress();
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [movieTitle]);
  useEffect(() => {
    if (avatarQueue.length > 0) {
      const { index, profiles } = avatarQueue[0];
      generateCharacterAvatar(index, profiles).finally(() => {
        setAvatarQueue((q) => q.slice(1));
      });
    }
  }, [avatarQueue]);
  const urlToDataUrl = async (url) => {
    try {
      const u = new URL(url);
      const blocked = ["page-images.websim.com"].some((h) => u.hostname.endsWith(h));
      if (blocked) return null;
      const response = await fetch(url, { mode: "cors" });
      if (!response.ok) return null;
      const blob = await response.blob();
      return await new Promise((res, rej) => {
        const r = new FileReader();
        r.onloadend = () => res(r.result);
        r.onerror = rej;
        r.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  };
  const generateCharacterAvatar = async (index, profiles) => {
    const currentProfiles = profiles || characterProfiles;
    const char = currentProfiles[index];
    if (!char) return;
    setGeneratingAvatar(index);
    const promptPayload = {
      movieTitle,
      genreIdea,
      eraSetting,
      photoStyle,
      shot: { camera: "CLOSE-UP portrait", environment: "neutral gray studio backdrop", action: "head-and-shoulders, neutral expression, facing camera, high-detail, photorealistic" },
      characterSheet: [buildCharacterSpec(char)]
    };
    if (char.faceRefUrl) promptPayload.shot.action += ` Must perfectly match the provided reference image for face, hair, and build.`;
    const prompt = await nanoBananaVisualPrompt(promptPayload);
    const imageGenPayload = { prompt, aspect_ratio: "1:1" };
    if (char.faceRefUrl) {
      try {
        const dataUrl = await urlToDataUrl(char.faceRefUrl);
        if (dataUrl) imageGenPayload.image_inputs = [{ url: dataUrl }];
      } catch (e) {
        console.warn(`Avatar ref image blocked/failed:`, e);
      }
    }
    try {
      const res = await wsImageGen(imageGenPayload);
      setCharacterProfiles((prevProfiles) => {
        const newProfiles = JSON.parse(JSON.stringify(prevProfiles));
        if (newProfiles[index]) newProfiles[index].avatarUrl = res.url;
        return newProfiles;
      });
    } catch (e) {
      console.error("Error generating character avatar:", e);
      showProgress(`Failed to generate avatar for ${char?.name || "character"}`, 100);
      hideProgress();
    } finally {
      setGeneratingAvatar(null);
    }
  };
  const generateAvatarsForAll = async (profiles) => {
    const updatedProfilesWithPlaceholders = profiles.map((p) => ({ ...p, avatarUrl: null }));
    setCharacterProfiles(updatedProfilesWithPlaceholders);
    for (let i = 0; i < profiles.length; i++) await generateCharacterAvatar(i, profiles);
  };
  const generateExtrasAvatarsForAll = async (profiles) => {
    const extrasWithPlaceholders = profiles.map((p) => ({ ...p, avatarUrl: p.avatarUrl || null, isExtra: true }));
    setExtrasProfiles(extrasWithPlaceholders);
    for (let i = 0; i < extrasWithPlaceholders.length; i++) {
      const prompt = await nanoBananaVisualPrompt({
        movieTitle,
        genreIdea,
        eraSetting,
        photoStyle,
        shot: { camera: "CLOSE-UP", environment: "neutral gray studio", action: "head-and-shoulders portrait" },
        characterSheet: [buildCharacterSpec(extrasWithPlaceholders[i])]
      });
      const res = await wsImageGen({ prompt, aspect_ratio: "1:1" });
      setExtrasProfiles((prev) => {
        const np = [...prev];
        np[i] = { ...np[i], avatarUrl: res.url };
        return np;
      });
    }
  };
  const extractCharactersFromScript = () => {
    if (!finalScript) return [];
    const characterPattern = /^([A-Z][A-Z\s.-]+)(?=\s*$|\s*\(.*\)\s*$)/gm;
    const matches = finalScript.match(characterPattern);
    if (!matches) return [];
    const uniqueCharacters = [...new Set(matches.map((name) => name.trim()))];
    return uniqueCharacters.filter(
      (char) => char.length > 1 && !["FADE IN", "FADE OUT", "CUT TO", "INTERIOR", "EXTERIOR", "INT.", "EXT.", "INT", "EXT", "CONTINUED", "V.O.", "O.S."].some((keyword) => char.startsWith(keyword)) && !/^[\\s]*$/.test(char)
    );
  };
  const generateCharacterProfiles = async (characterIndexToRegenerate = null) => {
    if (!movieTitle || !plot || !genreIdea || !eraSetting || !photoStyle) {
      showProgress("Please complete the movie idea first", 100);
      hideProgress();
      return;
    }
    let systemPromptContent, userPromptContent;
    if (characterIndexToRegenerate !== null) {
      setRegeneratingCharacter(characterIndexToRegenerate);
      const characterToRegenerate = characterProfiles[characterIndexToRegenerate];
      if (!characterToRegenerate) {
        alert("Character not found for regeneration.");
        setRegeneratingCharacter(null);
        return;
      }
      showProgress("Refining character...", 10);
      systemPromptContent = `You are a world-class casting director and character designer. Your task is to **refine and enhance the profile for a specific character**, keeping their core identity intact.
The output MUST be a JSON object with a "characters" array containing only this single character.
CRITICAL: Do NOT change the character's name.
For the character, provide:
- name
- physical: { age, sex, hair, eyes, nose, mouth, body, bodyType }
- clothing: { shirtColor, shirtType, pants, pantsColorTypeLength, skirt, skirtColor, skirtTypeLength, shorts, shortsType, shortsLength } (use "N/A" when not worn)
- personality
- role
Return ONLY the JSON.`;
      userPromptContent = `Movie: ${movieTitle}
Plot: ${plot}
Genre: ${genreIdea}
Era: ${eraSetting}

Refine the character profile for **${characterToRegenerate.name}**. Maintain their name and core role, but enhance the physical and clothing descriptions to be even more specific and detailed for the AI image generator.
The current profile is:
${JSON.stringify(characterToRegenerate, null, 2)}

Make the new profile more detailed and visually descriptive. Do not change the name.`;
    } else {
      setCharacterLoading(true);
      const characterNamesFromScript = extractCharactersFromScript();
      const characterPromptInfo = characterNamesFromScript.length > 0 ? `The screenplay has been written. The primary characters detected are: ${characterNamesFromScript.join(", ")}. Base your profiles on these characters.` : `Create 3-5 main characters for the movie concept.`;
      const existingCharactersPrompt = characterProfiles.length > 0 ? `Current characters are already defined: ${JSON.stringify(characterProfiles.map((p) => p.name))}. If the script introduces new characters, create profiles for them. If the script contains characters from the existing list, you can either ignore them or refine their profiles based on the script's context. The script is the source of truth for characters.` : ``;
      systemPromptContent = `You are a world-class casting director and character designer. Create hyper-detailed character profiles for a ${genreIdea} movie set in ${eraSetting}.
Output MUST be {"characters":[...], "extras":[...]}.
For "characters": primary cast with:
 - name
 - physical: { age, sex, hair, eyes, nose, mouth, body, bodyType } with precise, immutable values
 - clothing: { shirtColor, shirtType, pants, pantsColorTypeLength, skirt, skirtColor, skirtTypeLength, shorts, shortsType, shortsLength } (use "N/A" when not worn)
 - personality
 - role
For "extras": create 4-8 consistent, reusable extras labeled with unique names (e.g., "Bar Patron 1", "City Commuter 2") with the same physical/clothing schema; add field isExtra: true. Make them generic to the setting and lock wardrobe for continuity.
CRITICAL: Use concrete specifics to ensure visual consistency. Return ONLY JSON.`;
      userPromptContent = `Movie: ${movieTitle}
Plot: ${plot}
Genre: ${genreIdea}
Era: ${eraSetting}
Photo Style: ${photoStyle}
${existingCharactersPrompt}

Create character profiles for this movie concept with hyper-detailed, consistent physical descriptions.`;
    }
    try {
      const completion = await wsChat({
        messages: [
          { role: "system", content: systemPromptContent },
          { role: "user", content: userPromptContent }
        ],
        json: true
      });
      const characterData = JSON.parse(completion.content);
      if (!characterData.characters || !Array.isArray(characterData.characters) || characterData.characters.length === 0)
        throw new Error("No characters array generated or it is empty");
      if (characterIndexToRegenerate !== null) {
        const newProfileData = characterData.characters[0];
        const oldProfile = characterProfiles[characterIndexToRegenerate] || {};
        if (newProfileData.name && oldProfile.name && newProfileData.name.toLowerCase() !== oldProfile.name.toLowerCase()) {
          console.warn("AI changed character name during regeneration. Forcing original name.");
          newProfileData.name = oldProfile.name;
        }
        const newProfiles = [...characterProfiles];
        newProfiles[characterIndexToRegenerate] = {
          ...newProfileData,
          avatarUrl: oldProfile.avatarUrl,
          faceRefUrl: oldProfile.faceRefUrl
        };
        setCharacterProfiles(newProfiles);
        setAvatarQueue((q) => [...q, { index: characterIndexToRegenerate, profiles: newProfiles }]);
        showProgress(`Character updated: ${newProfileData.name}`, 100);
        hideProgress();
      } else {
        const newProfilesFromAI = characterData.characters;
        let updatedProfiles = [...characterProfiles];
        let profilesWereAdded = false;
        newProfilesFromAI.forEach((newChar) => {
          const existingIndex = updatedProfiles.findIndex((p) => p.name.toLowerCase() === newChar.name.toLowerCase());
          if (existingIndex > -1) {
            const oldProfile = updatedProfiles[existingIndex];
            updatedProfiles[existingIndex] = {
              ...newChar,
              characterId: oldProfile.characterId,
              avatarUrl: oldProfile.avatarUrl,
              faceRefUrl: oldProfile.faceRefUrl
            };
          } else {
            updatedProfiles.push({ ...newChar, characterId: uuidv4(), avatarUrl: null, faceRefUrl: null });
            profilesWereAdded = true;
          }
        });
        setCharacterProfiles(updatedProfiles);
        if (profilesWereAdded || characterProfiles.length === 0) await generateAvatarsForAll(updatedProfiles);
        if (characterData.extras && Array.isArray(characterData.extras)) {
          const newExtrasFromAI = characterData.extras.map((e) => ({ ...e, isExtra: true }));
          const mergedExtras = [...extrasProfiles];
          newExtrasFromAI.forEach((ne) => {
            const idx = mergedExtras.findIndex((e) => e.name?.toLowerCase() === ne.name?.toLowerCase());
            if (idx > -1)
              mergedExtras[idx] = { ...ne, avatarUrl: mergedExtras[idx].avatarUrl || null, characterId: mergedExtras[idx].characterId || uuidv4() };
            else
              mergedExtras.push({ ...ne, avatarUrl: null, characterId: uuidv4(), isExtra: true });
          });
          setExtrasProfiles(mergedExtras);
          await generateExtrasAvatarsForAll(mergedExtras);
        }
        setStep(2);
        showProgress("Character profiles ready", 100);
        hideProgress();
      }
    } catch (error) {
      console.error("Error generating character profiles:", error);
      showProgress("Failed to generate character profiles", 100);
      hideProgress();
    } finally {
      if (characterIndexToRegenerate !== null) setRegeneratingCharacter(null);
      else setCharacterLoading(false);
    }
  };
  const generateScript = async () => {
    if (characterProfiles.length === 0) {
      showProgress("Add characters before writing the script", 100);
      hideProgress();
      return;
    }
    setScriptLoading(true);
    showProgress("Writing screenplay...", 15);
    try {
      const characterList = characterProfiles.map((char) => `${char.name} - ${char.role}`).join(", ");
      const completion = await wsChat({
        messages: [
          {
            role: "system",
            content: `You are a professional screenplay writer. Create a ${minutesToExtract}-minute movie script in proper screenplay format.
Include character names in ALL CAPS when they speak, scene headings, action lines, and dialogue.
Use these specific characters (schema enforced for consistency): ${JSON.stringify(characterProfiles)}`
          },
          {
            role: "user",
            content: `Write a ${minutesToExtract}-minute ${genreIdea} movie script titled "${movieTitle}" set in ${eraSetting}. 
            Plot: ${plot}
            Use these characters: ${characterList}`
          }
        ]
      });
      setFinalScript(completion.content);
      setStep(3);
      showProgress("Screenplay generated", 100);
      hideProgress();
    } catch (error) {
      console.error("Error generating script:", error);
      showProgress("Failed to generate script", 100);
      hideProgress();
    } finally {
      setScriptLoading(false);
    }
  };
  const storeImageLocally = async (imageUrl, imageKey) => {
    try {
      const response = await fetch(imageUrl);
      if (!response.ok) throw new Error(`Failed to fetch image: ${response.status}`);
      const blob = await response.blob();
      setImageBlobs((prev) => new Map(prev.set(imageKey, blob)));
      return true;
    } catch (error) {
      console.error(`Error storing image ${imageKey}:`, error);
      return false;
    }
  };
  const getSceneKey = (env) => (env || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const generateImageForShot = async (shot, minute, shotNumber, isRegenerate = false, previousShotImageUrl = null) => {
    try {
      const characterSheet = [];
      const character_ref_urls = [];
      const allPeople = [...characterProfiles, ...extrasProfiles];
      if (shot.cast?.characters && allPeople.length > 0) {
        for (const charName of shot.cast?.characters || []) {
          const charDetail = allPeople.find((c) => {
            const cNameLower = c.name.toLowerCase();
            const charNameLower = charName.toLowerCase().trim();
            return cNameLower === charNameLower || cNameLower.split(" ")[0] === charNameLower;
          });
          if (charDetail) {
            characterSheet.push(buildCharacterSpec(charDetail));
            const refUrl = !charDetail.isExtra && (charDetail.faceRefUrl || charDetail.avatarUrl) ? charDetail.faceRefUrl || charDetail.avatarUrl : null;
            if (refUrl) character_ref_urls.push(refUrl);
          }
        }
      }
      const genericCrowdTerms = /(extra|extras|crowd|bystander|patron|commuter|passer|students|audience|spectator)/i;
      const missingRefs = (shot.cast?.characters || []).filter((n) => {
        if (genericCrowdTerms.test(n)) return false;
        const c = allPeople.find((x) => x.name.toLowerCase() === n.toLowerCase().trim() || x.name.split(" ")[0].toLowerCase() === n.toLowerCase().trim());
        if (!c) return false;
        return !c.isExtra && !(c.faceRefUrl || c.avatarUrl);
      });
      if (missingRefs.length) {
        showProgress(`Shot ${shotNumber}: missing face refs: ${missingRefs.join(", ")}`, 100);
        shot.imageUrl = null;
        return false;
      }
      if ((shot.cast?.characters?.some((n) => genericCrowdTerms.test(n)) || /crowd|busy|market|bar|street|audience|school|station/i.test(shot.environment + " " + shot.action)) && extrasProfiles.length) {
        const toAdd = Math.min(4, extrasProfiles.length);
        for (let i = 0; i < toAdd; i++) {
          characterSheet.push(buildCharacterSpec(extrasProfiles[i]));
          if (extrasProfiles[i].avatarUrl) character_ref_urls.push(extrasProfiles[i].avatarUrl);
        }
      }
      const sKey = getSceneKey(shot.environment);
      const continuityImageUrl = sceneRefs[sKey] || previousShotImageUrl;
      let image_inputs = [];
      if (character_ref_urls.length > 0) {
        try {
          const dataUrls = await Promise.all(character_ref_urls.map((url) => urlToDataUrl(url)));
          image_inputs = dataUrls.filter(Boolean).map((dataUrl) => ({ url: dataUrl }));
        } catch (e) {
          console.warn(`Ref images blocked/failed for shot ${shotNumber}:`, e);
        }
      }
      const visualPrompt = await nanoBananaVisualPrompt({
        movieTitle,
        genreIdea,
        eraSetting,
        photoStyle,
        shot: {
          camera: shot.camera,
          environment: shot.environment,
          action: shot.action.replace(/['\\\"“”‘’].*?['\\\"“”‘’]|says|tells|speaks|shouts|whispers|dialogue/gi, "")
        },
        characterSheet,
        continuityImageUrl,
        shotObjects: shot.objects || []
      });
      shot.prompt = visualPrompt;
      const imageGenPayload = { prompt: visualPrompt, aspect_ratio: "16:9" };
      if (image_inputs.length > 0) imageGenPayload.image_inputs = image_inputs;
      const imageResult = await wsImageGen(imageGenPayload);
      shot.imageUrl = imageResult.url;
      const imageKey = `${movieTitle}_${minute}_${shotNumber}`;
      await storeImageLocally(imageResult.url, imageKey);
      if (sKey && !sceneRefs[sKey]) setSceneRefs((prev) => ({ ...prev, [sKey]: imageResult.url }));
      return true;
    } catch (error) {
      console.error(`Error generating image for shot ${shotNumber}:`, error);
      showProgress(`Shot ${shotNumber} failed`, 100);
      shot.imageUrl = null;
      return false;
    }
  };
  const regenerateShot = async (minuteIndex, shotIndex) => {
    const shotKey = `${minuteIndex}_${shotIndex}`;
    setRegeneratingShot(shotKey);
    showProgress(`Regenerating shot ${shotIndex + 1}...`, 10);
    try {
      const shot = minutes[minuteIndex].shots[shotIndex];
      let previousShotImageUrl = null;
      if (shotIndex > 0) previousShotImageUrl = minutes[minuteIndex].shots[shotIndex - 1].imageUrl;
      else if (minuteIndex > 0) {
        const prevMinute = minutes[minuteIndex - 1];
        if (prevMinute && prevMinute.shots.length > 0) previousShotImageUrl = prevMinute.shots[prevMinute.shots.length - 1].imageUrl;
      }
      const success = await generateImageForShot(shot, minuteIndex + 1, shotIndex + 1, true, previousShotImageUrl);
      if (success) {
        const newMinutes = [...minutes];
        setMinutes(newMinutes);
        showProgress(`Shot ${shotIndex + 1} updated`, 100);
        hideProgress();
      }
    } catch (error) {
      console.error("Error regenerating shot:", error);
      showProgress("Failed to regenerate shot", 100);
      hideProgress();
    } finally {
      setRegeneratingShot(null);
    }
  };
  const generateMinute = async (minuteNumber) => {
    if (!finalScript) {
      showProgress("Generate the screenplay first", 100);
      hideProgress();
      return;
    }
    setMinuteLoading(true);
    setCurrentMinute(minuteNumber);
    try {
      showProgress(`Breaking down minute ${minuteNumber}...`, 10);
      const completion = await wsChat({
        messages: [
          {
            role: "system",
            content: `Analyze minute ${minuteNumber} of this ${minutesToExtract}-minute script and create exactly 12 shots. Return JSON with this structure:
{
  "script": "The script content for this minute",
  "shots": [
    {
      "shotNumber": 1,
      "camera": "camera angle/movement (e.g., CLOSE-UP, MEDIUM SHOT, WIDE SHOT, etc.)",
      "environment": "single, specific location (LOCKED)",
      "action": "what happens in this shot (visual-only)",
      "objects": ["list of props or items characters hold/wear/use"],
      "cast": {
        "characters": ["character names in this shot"]
      }
    }
  ]
}
Make sure to return exactly 12 shots numbered 1-12.`
          },
          { role: "user", content: `Script: ${finalScript}

Break down minute ${minuteNumber} of ${minutesToExtract} total minutes into exactly 12 shots.` }
        ],
        json: true
      });
      const minuteBreakdown = JSON.parse(completion.content);
      if (minuteBreakdown.shots.length !== 12) {
        while (minuteBreakdown.shots.length < 12) {
          const lastShot = minuteBreakdown.shots[minuteBreakdown.shots.length - 1] || {};
          minuteBreakdown.shots.push({
            shotNumber: minuteBreakdown.shots.length + 1,
            camera: lastShot.camera || "MEDIUM SHOT",
            environment: lastShot.environment || "Same location",
            action: "Continue scene",
            cast: lastShot.cast || { characters: [] }
          });
        }
        minuteBreakdown.shots = minuteBreakdown.shots.slice(0, 12);
        minuteBreakdown.shots.forEach((shot, index) => {
          shot.shotNumber = index + 1;
        });
      }
      let previousShotImageUrl = null;
      if (minuteNumber > 1) {
        const prevMinute = minutes[minuteNumber - 2];
        if (prevMinute && prevMinute.shots && prevMinute.shots.length > 0)
          previousShotImageUrl = prevMinute.shots[prevMinute.shots.length - 1].imageUrl;
      }
      let completed = 0;
      for (const shot of minuteBreakdown.shots) {
        await generateImageForShot(shot, minuteNumber, shot.shotNumber, false, previousShotImageUrl);
        previousShotImageUrl = shot.imageUrl;
        completed++;
        showProgress(`Minute ${minuteNumber}: rendering shot ${completed}/12`, Math.round(completed / 12 * 100));
      }
      const newMinutes = [...minutes];
      newMinutes[minuteNumber - 1] = minuteBreakdown;
      setMinutes(newMinutes);
      showProgress(`Minute ${minuteNumber} complete`, 100);
      hideProgress();
      if (minuteNumber === minutesToExtract) {
        setStep(4);
      }
    } catch (error) {
      console.error(`Error processing minute ${minuteNumber}:`, error);
      showProgress(`Failed to generate minute ${minuteNumber}`, 100);
      hideProgress();
    } finally {
      setMinuteLoading(false);
      setCurrentMinute(0);
    }
  };
  const exportPitchDeck = async () => {
    setLoading(true);
    showProgress("Packaging pitch deck...", 10);
    try {
      const zip = new JSZip();
      const imgFolder = zip.folder("images");
      let imageCounter = 1;
      const displayTitle = movieTitle && movieTitle === movieTitle.toLowerCase() ? movieTitle.toUpperCase() : movieTitle;
      const completionSummary = await wsChat({
        messages: [
          { role: "system", content: "Write a concise, compelling back-of-box movie summary (2\u20133 sentences). Focus on hook, stakes, and tone. No spoilers." },
          { role: "user", content: `Title: ${movieTitle}
Genre: ${genreIdea}
Era/Setting: ${eraSetting}
Plot: ${plot}` }
        ]
      });
      const aiSummary = (completionSummary.content || "").trim();
      let deckHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${movieTitle} - Pitch Deck</title>
        <style>
          body { font-family: 'Courier New', monospace; background:#0a0a0a; color:#e0e0e0; max-width:1200px; margin:0 auto; padding:20px;}
          h1{font-size:3rem;margin-bottom:10px}
          h2{margin:24px 0 12px 0;border-bottom:2px solid #00ffff;padding-bottom:8px}
          .script{background:#000; padding:16px; white-space:pre-wrap; border:1px solid #00ffff}
          .shots-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
          .shot{border:1px solid #ff006e; padding:10px}
          .character-profiles{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}
          .character-card{border:1px solid #ff10f0; padding:12px}
          img{max-width:100%;height:auto;display:block}
        </style>
      </head>
      <body>
        <div class="title-page">
          <h1>${displayTitle}</h1>
          <h3>Summary
          ${aiSummary}
          </h3>
        </div>
        <div class="script">
          ${finalScript}
        </div>
        <div class="shots-grid">
          ${minutes.map((minute, idx) => {
        const minuteNumber = idx + 1;
        return `
            <div class="shot">
              <h2>Minute ${minuteNumber}</h2>
              <div class="shot-content">
                ${minute.shots.map((shot) => `
                  <div class="shot-item">
                    <h3>Shot ${shot.shotNumber}</h3>
                    <p><strong>Camera:</strong> ${shot.camera}</p>
                    <p><strong>Environment:</strong> ${shot.environment}</p>
                    <p><strong>Action:</strong> ${shot.action}</p>
                    <p><strong>Cast:</strong> ${shot.cast?.characters?.join(", ") || "N/A"}</p>
                    <p><strong>Objects:</strong> ${shot.objects?.join(", ") || "N/A"}</p>
                    <img src="${shot.imageUrl || "https://via.placeholder.com/1200x800?text=No+Image"}" alt="Shot ${shot.shotNumber}" />
                  </div>
                `).join("")}
              </div>
            </div>
            `;
      }).join("")}
        </div>
      </body>
      </html>
      `;
      const zipData = await zip.generateAsync({ type: "blob" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(zipData);
      a.download = `${movieTitle}.zip`;
      a.click();
      setLoading(false);
      showProgress("Pitch deck exported successfully", 100);
    } catch (error) {
      console.error("Error exporting pitch deck:", error);
      showProgress("Failed to export pitch deck", 100);
      setLoading(false);
    }
  };
  return /* @__PURE__ */ jsxDEV("div", { className: "app", children: [
    /* @__PURE__ */ jsxDEV(ProgressHUD, { progress }, void 0, false, {
      fileName: "<stdin>",
      lineNumber: 638,
      columnNumber: 7
    }, this),
    /* @__PURE__ */ jsxDEV("div", { className: "main-content", children: [
      /* @__PURE__ */ jsxDEV("h1", { children: "Movie Script Generator" }, void 0, false, {
        fileName: "<stdin>",
        lineNumber: 640,
        columnNumber: 9
      }, this),
      /* @__PURE__ */ jsxDEV("p", { children: "Bring your cinematic vision to life. From idea to pitch deck, instantly." }, void 0, false, {
        fileName: "<stdin>",
        lineNumber: 641,
        columnNumber: 9
      }, this),
      /* @__PURE__ */ jsxDEV("div", { className: "step-container", children: [
        /* @__PURE__ */ jsxDEV("div", { className: `step ${step === 1 ? "active" : ""}`, children: [
          /* @__PURE__ */ jsxDEV("h2", { children: "1. Craft Your Idea" }, void 0, false, {
            fileName: "<stdin>",
            lineNumber: 645,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV("div", { className: "form-group", children: [
            /* @__PURE__ */ jsxDEV("label", { children: "Movie Title" }, void 0, false, {
              fileName: "<stdin>",
              lineNumber: 647,
              columnNumber: 15
            }, this),
            /* @__PURE__ */ jsxDEV(
              "input",
              {
                type: "text",
                value: movieTitle,
                onChange: (e) => setMovieTitle(e.target.value),
                placeholder: "Enter movie title"
              },
              void 0,
              false,
              {
                fileName: "<stdin>",
                lineNumber: 648,
                columnNumber: 15
              },
              this
            )
          ] }, void 0, true, {
            fileName: "<stdin>",
            lineNumber: 646,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV("div", { className: "form-group", children: [
            /* @__PURE__ */ jsxDEV("label", { children: "Plot" }, void 0, false, {
              fileName: "<stdin>",
              lineNumber: 656,
              columnNumber: 15
            }, this),
            /* @__PURE__ */ jsxDEV(
              "textarea",
              {
                value: plot,
                onChange: (e) => setPlot(e.target.value),
                placeholder: "Describe your movie's plot"
              },
              void 0,
              false,
              {
                fileName: "<stdin>",
                lineNumber: 657,
                columnNumber: 15
              },
              this
            )
          ] }, void 0, true, {
            fileName: "<stdin>",
            lineNumber: 655,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV("div", { className: "form-group", children: [
            /* @__PURE__ */ jsxDEV("label", { children: "Genre" }, void 0, false, {
              fileName: "<stdin>",
              lineNumber: 664,
              columnNumber: 15
            }, this),
            /* @__PURE__ */ jsxDEV(
              "input",
              {
                type: "text",
                value: genreIdea,
                onChange: (e) => setGenreIdea(e.target.value),
                placeholder: "e.g., Sci-Fi, Romance, Action"
              },
              void 0,
              false,
              {
                fileName: "<stdin>",
                lineNumber: 665,
                columnNumber: 15
              },
              this
            )
          ] }, void 0, true, {
            fileName: "<stdin>",
            lineNumber: 663,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV("div", { className: "form-group", children: [
            /* @__PURE__ */ jsxDEV("label", { children: "Era/Setting" }, void 0, false, {
              fileName: "<stdin>",
              lineNumber: 673,
              columnNumber: 15
            }, this),
            /* @__PURE__ */ jsxDEV(
              "input",
              {
                type: "text",
                value: eraSetting,
                onChange: (e) => setEraSetting(e.target.value),
                placeholder: "e.g., 1920s, Future, Ancient Rome"
              },
              void 0,
              false,
              {
                fileName: "<stdin>",
                lineNumber: 674,
                columnNumber: 15
              },
              this
            )
          ] }, void 0, true, {
            fileName: "<stdin>",
            lineNumber: 672,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV("div", { className: "form-group", children: [
            /* @__PURE__ */ jsxDEV("label", { children: "Photo Style" }, void 0, false, {
              fileName: "<stdin>",
              lineNumber: 682,
              columnNumber: 15
            }, this),
            /* @__PURE__ */ jsxDEV(
              "input",
              {
                type: "text",
                value: photoStyle,
                onChange: (e) => setPhotoStyle(e.target.value),
                placeholder: "e.g., Cinematic, Realistic, Surreal"
              },
              void 0,
              false,
              {
                fileName: "<stdin>",
                lineNumber: 683,
                columnNumber: 15
              },
              this
            )
          ] }, void 0, true, {
            fileName: "<stdin>",
            lineNumber: 681,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV("div", { className: "form-group", children: [
            /* @__PURE__ */ jsxDEV("label", { children: "Minutes to Extract" }, void 0, false, {
              fileName: "<stdin>",
              lineNumber: 691,
              columnNumber: 15
            }, this),
            /* @__PURE__ */ jsxDEV(
              "input",
              {
                type: "number",
                value: minutesToExtract,
                onChange: (e) => setMinutesToExtract(parseInt(e.target.value) || 5),
                min: "1",
                max: "60"
              },
              void 0,
              false,
              {
                fileName: "<stdin>",
                lineNumber: 692,
                columnNumber: 15
              },
              this
            )
          ] }, void 0, true, {
            fileName: "<stdin>",
            lineNumber: 690,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV(
            "button",
            {
              onClick: generateCharacterProfiles,
              disabled: characterLoading || scriptLoading || minuteLoading,
              className: "btn",
              children: characterLoading ? "Generating Characters..." : "Generate Characters"
            },
            void 0,
            false,
            {
              fileName: "<stdin>",
              lineNumber: 700,
              columnNumber: 13
            },
            this
          )
        ] }, void 0, true, {
          fileName: "<stdin>",
          lineNumber: 644,
          columnNumber: 11
        }, this),
        /* @__PURE__ */ jsxDEV("div", { className: `step ${step === 2 ? "active" : ""}`, children: [
          /* @__PURE__ */ jsxDEV("h2", { children: "2. Generate Characters" }, void 0, false, {
            fileName: "<stdin>",
            lineNumber: 710,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV("div", { className: "character-list", children: characterProfiles.map((char, index) => /* @__PURE__ */ jsxDEV("div", { className: "character-card", children: [
            /* @__PURE__ */ jsxDEV("h3", { children: char.name }, void 0, false, {
              fileName: "<stdin>",
              lineNumber: 714,
              columnNumber: 19
            }, this),
            /* @__PURE__ */ jsxDEV("p", { children: [
              /* @__PURE__ */ jsxDEV("strong", { children: "Role:" }, void 0, false, {
                fileName: "<stdin>",
                lineNumber: 715,
                columnNumber: 22
              }, this),
              " ",
              char.role
            ] }, void 0, true, {
              fileName: "<stdin>",
              lineNumber: 715,
              columnNumber: 19
            }, this),
            /* @__PURE__ */ jsxDEV("p", { children: [
              /* @__PURE__ */ jsxDEV("strong", { children: "Physical:" }, void 0, false, {
                fileName: "<stdin>",
                lineNumber: 716,
                columnNumber: 22
              }, this),
              " ",
              char.physical?.age || "N/A",
              "; ",
              char.physical?.sex || "N/A",
              "; ",
              char.physical?.hair || "N/A",
              "; ",
              char.physical?.eyes || "N/A",
              "; ",
              char.physical?.nose || "N/A",
              "; ",
              char.physical?.mouth || "N/A",
              "; ",
              char.physical?.body || "N/A",
              "; ",
              char.physical?.bodyType || "N/A"
            ] }, void 0, true, {
              fileName: "<stdin>",
              lineNumber: 716,
              columnNumber: 19
            }, this),
            /* @__PURE__ */ jsxDEV("p", { children: [
              /* @__PURE__ */ jsxDEV("strong", { children: "Clothing:" }, void 0, false, {
                fileName: "<stdin>",
                lineNumber: 717,
                columnNumber: 22
              }, this),
              " ",
              char.clothing?.shirtColor || "N/A",
              " ",
              char.clothing?.shirtType || "",
              "; ",
              char.clothing?.pants || "N/A",
              " ",
              char.clothing?.pantsColorTypeLength || "",
              "; ",
              char.clothing?.skirt || "N/A",
              " ",
              char.clothing?.skirtColor || "",
              " ",
              char.clothing?.skirtTypeLength || "",
              "; ",
              char.clothing?.shorts || "N/A",
              " ",
              char.clothing?.shortsType || "",
              " ",
              char.clothing?.shortsLength || ""
            ] }, void 0, true, {
              fileName: "<stdin>",
              lineNumber: 717,
              columnNumber: 19
            }, this),
            /* @__PURE__ */ jsxDEV("p", { children: [
              /* @__PURE__ */ jsxDEV("strong", { children: "Avatar:" }, void 0, false, {
                fileName: "<stdin>",
                lineNumber: 718,
                columnNumber: 22
              }, this),
              " ",
              /* @__PURE__ */ jsxDEV("img", { src: char.avatarUrl || "https://via.placeholder.com/100x100?text=No+Avatar", alt: "Avatar" }, void 0, false, {
                fileName: "<stdin>",
                lineNumber: 718,
                columnNumber: 47
              }, this)
            ] }, void 0, true, {
              fileName: "<stdin>",
              lineNumber: 718,
              columnNumber: 19
            }, this),
            /* @__PURE__ */ jsxDEV("p", { children: [
              /* @__PURE__ */ jsxDEV("strong", { children: "Face Ref:" }, void 0, false, {
                fileName: "<stdin>",
                lineNumber: 719,
                columnNumber: 22
              }, this),
              " ",
              /* @__PURE__ */ jsxDEV("img", { src: char.faceRefUrl || "https://via.placeholder.com/100x100?text=No+Ref", alt: "Face Ref" }, void 0, false, {
                fileName: "<stdin>",
                lineNumber: 719,
                columnNumber: 49
              }, this)
            ] }, void 0, true, {
              fileName: "<stdin>",
              lineNumber: 719,
              columnNumber: 19
            }, this)
          ] }, index, true, {
            fileName: "<stdin>",
            lineNumber: 713,
            columnNumber: 17
          }, this)) }, void 0, false, {
            fileName: "<stdin>",
            lineNumber: 711,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV(
            "button",
            {
              onClick: generateScript,
              disabled: scriptLoading || minuteLoading,
              className: "btn",
              children: scriptLoading ? "Writing Screenplay..." : "Write Screenplay"
            },
            void 0,
            false,
            {
              fileName: "<stdin>",
              lineNumber: 723,
              columnNumber: 13
            },
            this
          )
        ] }, void 0, true, {
          fileName: "<stdin>",
          lineNumber: 709,
          columnNumber: 11
        }, this),
        /* @__PURE__ */ jsxDEV("div", { className: `step ${step === 3 ? "active" : ""}`, children: [
          /* @__PURE__ */ jsxDEV("h2", { children: "3. Write the Script" }, void 0, false, {
            fileName: "<stdin>",
            lineNumber: 733,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV("div", { className: "script-display", children: /* @__PURE__ */ jsxDEV("pre", { children: finalScript }, void 0, false, {
            fileName: "<stdin>",
            lineNumber: 735,
            columnNumber: 15
          }, this) }, void 0, false, {
            fileName: "<stdin>",
            lineNumber: 734,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV(
            "button",
            {
              onClick: generateMinute,
              disabled: minuteLoading,
              className: "btn",
              children: minuteLoading ? "Breaking Down Minute..." : "Break Down Minute"
            },
            void 0,
            false,
            {
              fileName: "<stdin>",
              lineNumber: 737,
              columnNumber: 13
            },
            this
          )
        ] }, void 0, true, {
          fileName: "<stdin>",
          lineNumber: 732,
          columnNumber: 11
        }, this),
        /* @__PURE__ */ jsxDEV("div", { className: `step ${step === 4 ? "active" : ""}`, children: [
          /* @__PURE__ */ jsxDEV("h2", { children: "4. Build the Storyboard" }, void 0, false, {
            fileName: "<stdin>",
            lineNumber: 747,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV("div", { className: "storyboard", children: minutes.map((minute, idx) => /* @__PURE__ */ jsxDEV("div", { className: "minute", children: [
            /* @__PURE__ */ jsxDEV("h3", { children: [
              "Minute ",
              idx + 1
            ] }, void 0, true, {
              fileName: "<stdin>",
              lineNumber: 751,
              columnNumber: 19
            }, this),
            /* @__PURE__ */ jsxDEV("div", { className: "shots", children: minute.shots.map((shot, shotIdx) => /* @__PURE__ */ jsxDEV("div", { className: "shot-item", children: [
              /* @__PURE__ */ jsxDEV("h4", { children: [
                "Shot ",
                shot.shotNumber
              ] }, void 0, true, {
                fileName: "<stdin>",
                lineNumber: 755,
                columnNumber: 25
              }, this),
              /* @__PURE__ */ jsxDEV("p", { children: [
                /* @__PURE__ */ jsxDEV("strong", { children: "Camera:" }, void 0, false, {
                  fileName: "<stdin>",
                  lineNumber: 756,
                  columnNumber: 28
                }, this),
                " ",
                shot.camera
              ] }, void 0, true, {
                fileName: "<stdin>",
                lineNumber: 756,
                columnNumber: 25
              }, this),
              /* @__PURE__ */ jsxDEV("p", { children: [
                /* @__PURE__ */ jsxDEV("strong", { children: "Environment:" }, void 0, false, {
                  fileName: "<stdin>",
                  lineNumber: 757,
                  columnNumber: 28
                }, this),
                " ",
                shot.environment
              ] }, void 0, true, {
                fileName: "<stdin>",
                lineNumber: 757,
                columnNumber: 25
              }, this),
              /* @__PURE__ */ jsxDEV("p", { children: [
                /* @__PURE__ */ jsxDEV("strong", { children: "Action:" }, void 0, false, {
                  fileName: "<stdin>",
                  lineNumber: 758,
                  columnNumber: 28
                }, this),
                " ",
                shot.action
              ] }, void 0, true, {
                fileName: "<stdin>",
                lineNumber: 758,
                columnNumber: 25
              }, this),
              /* @__PURE__ */ jsxDEV("p", { children: [
                /* @__PURE__ */ jsxDEV("strong", { children: "Cast:" }, void 0, false, {
                  fileName: "<stdin>",
                  lineNumber: 759,
                  columnNumber: 28
                }, this),
                " ",
                shot.cast?.characters?.join(", ") || "N/A"
              ] }, void 0, true, {
                fileName: "<stdin>",
                lineNumber: 759,
                columnNumber: 25
              }, this),
              /* @__PURE__ */ jsxDEV("p", { children: [
                /* @__PURE__ */ jsxDEV("strong", { children: "Objects:" }, void 0, false, {
                  fileName: "<stdin>",
                  lineNumber: 760,
                  columnNumber: 28
                }, this),
                " ",
                shot.objects?.join(", ") || "N/A"
              ] }, void 0, true, {
                fileName: "<stdin>",
                lineNumber: 760,
                columnNumber: 25
              }, this),
              /* @__PURE__ */ jsxDEV("img", { src: shot.imageUrl || "https://via.placeholder.com/1200x800?text=No+Image", alt: "Shot" }, void 0, false, {
                fileName: "<stdin>",
                lineNumber: 761,
                columnNumber: 25
              }, this)
            ] }, shotIdx, true, {
              fileName: "<stdin>",
              lineNumber: 754,
              columnNumber: 23
            }, this)) }, void 0, false, {
              fileName: "<stdin>",
              lineNumber: 752,
              columnNumber: 19
            }, this)
          ] }, idx, true, {
            fileName: "<stdin>",
            lineNumber: 750,
            columnNumber: 17
          }, this)) }, void 0, false, {
            fileName: "<stdin>",
            lineNumber: 748,
            columnNumber: 13
          }, this),
          /* @__PURE__ */ jsxDEV(
            "button",
            {
              onClick: exportPitchDeck,
              disabled: loading,
              className: "btn",
              children: loading ? "Exporting..." : "Export Pitch Deck"
            },
            void 0,
            false,
            {
              fileName: "<stdin>",
              lineNumber: 768,
              columnNumber: 13
            },
            this
          )
        ] }, void 0, true, {
          fileName: "<stdin>",
          lineNumber: 746,
          columnNumber: 11
        }, this)
      ] }, void 0, true, {
        fileName: "<stdin>",
        lineNumber: 643,
        columnNumber: 9
      }, this)
    ] }, void 0, true, {
      fileName: "<stdin>",
      lineNumber: 639,
      columnNumber: 7
    }, this)
  ] }, void 0, true, {
    fileName: "<stdin>",
    lineNumber: 637,
    columnNumber: 5
  }, this);
}
var stdin_default = MainApp;
export {
  stdin_default as default
};
