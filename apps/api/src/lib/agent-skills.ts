export type AgentSkill = {
  id: string;
  label: string;
  description: string;
  matches: RegExp;
  instruction: string;
};

export const AGENT_SKILLS: AgentSkill[] = [
  { id: "yt-ideas", label: "Video ideas", description: "Find topic opportunities from niche research, channel performance and audience questions.", matches: /\b(video ideas?|what should i make|content ideas?|topic ideas?)\b/i, instruction: "Generate specific video opportunities. Ground research-backed ideas in supplied video data, explain the evidence and audience gap, and never present guesses as measured trends." },
  { id: "yt-script", label: "Video scripts", description: "Write structured scripts in the creator's voice.", matches: /\b(write|create|draft|prepare).{0,35}\b(script|video script|youtube video)\b|\bscript for\b/i, instruction: "Create a complete, speakable script with a strong opening, clear progression, useful examples, natural transitions and a purposeful ending. Adapt to any supplied creator voice and retention notes. Do not fabricate personal stories or facts." },
  { id: "yt-hook", label: "Opening hooks", description: "Develop strong first-seconds openings.", matches: /\b(hooks?|opening|first 15 seconds|intro ideas?)\b/i, instruction: "Provide distinct opening options that quickly establish the viewer benefit, curiosity or stakes. Avoid misleading clickbait and explain what viewers see or hear in the opening." },
  { id: "yt-title", label: "Title workshop", description: "Generate and evaluate accurate, compelling titles.", matches: /\b(titles?|headline|title ideas?)\b/i, instruction: "Generate varied, accurate titles with clear viewer value. Keep important wording early for mobile display. Do not promise outcomes the video does not deliver." },
  { id: "yt-thumb", label: "Thumbnail concepts", description: "Plan clear thumbnail compositions and variants.", matches: /\b(thumbnails?|thumbnail concepts?|thumbnail ideas?)\b/i, instruction: "Describe testable thumbnail concepts: focal subject, composition, contrast, short optional text and emotional signal. Do not claim to have generated or edited an image unless an image tool actually did so." },
  { id: "yt-shorts", label: "Shorts planner", description: "Turn long-form material into concise vertical-video plans.", matches: /\b(shorts?|short.form|vertical clips?)\b/i, instruction: "Create standalone short-form cuts with a fast opening, one clear idea, concise narration, on-screen text and a natural ending. Use supplied transcript timestamps where available; never invent exact source timestamps." },
  { id: "yt-seo", label: "YouTube SEO", description: "Prepare descriptions, chapters, tags and search framing.", matches: /\b(seo|description|tags?|hashtags?|chapters?|keywords?)\b/i, instruction: "Prepare an accurate description, relevant search phrases, restrained tags and chapters only when timestamps or duration support them. Avoid keyword stuffing and misleading metadata." },
  { id: "yt-reply", label: "Comment replies", description: "Classify comments and draft creator-voice replies.", matches: /\b(comments?|reply|replies|respond to viewers)\b/i, instruction: "Classify comments into questions, appreciation, constructive criticism, ideas and spam. Draft a distinct concise reply to each useful comment in the creator's voice. Flag sensitive, unclear or fact-dependent comments for human review. Never claim a reply was posted unless the posting API confirms it." },
  { id: "yt-retention", label: "Retention analysis", description: "Interpret measured audience-retention data and recommend script improvements.", matches: /\b(retention|drop.?off|audience watch|viewer drop|where viewers leave)\b/i, instruction: "Analyse only supplied retention measurements. Identify meaningful dips and possible content explanations only where transcript context supports them. Separate observation from hypothesis and turn repeated patterns into specific next-script improvements." },
  { id: "yt-stats", label: "Channel statistics", description: "Explain channel performance using available analytics.", matches: /\b(stats?|analytics|performance|weekly report|channel report|views this week)\b/i, instruction: "Report only supplied measured metrics, compare like-for-like periods, state unavailable metrics and data delays, and separate facts from interpretations. Prioritise practical next actions." },
  { id: "yt-plan", label: "Publishing plan", description: "Build a realistic publishing calendar from audience and creator constraints.", matches: /\b(publishing plan|upload plan|schedule my week|content calendar|when should i post)\b/i, instruction: "Build a realistic calendar using supplied audience-active times, production capacity and prior content. Clearly label suggested times as recommendations, not guaranteed optimal times." },
  { id: "yt-human", label: "Humanise writing", description: "Make drafts sound natural and creator-authentic.", matches: /\b(humanise|humanize|make it sound natural|less robotic|my voice)\b/i, instruction: "Rewrite for natural spoken language, varied sentence rhythm and a specific human voice. Preserve factual meaning and do not invent personal experience." },
];

export function selectAgentSkills(message: string): AgentSkill[] {
  const selected = AGENT_SKILLS.filter((skill) => skill.matches.test(message));
  return selected.length ? selected : [];
}

export function buildAgentSkillInstructions(message: string): string {
  const selected = selectAgentSkills(message);
  if (!selected.length) return "";
  return "\n\nACTIVE METROAI SKILLS (apply the relevant workflows below):\n" +
    selected.map((skill) => `- ${skill.label}: ${skill.instruction}`).join("\n") +
    "\nThese are capabilities, not claims that external actions have occurred. Use connected data and backend operations where available; otherwise clearly identify the missing connection or action.";
}
