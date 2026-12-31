import { verifySecurityAnswer } from "./security-answer.ts";

type ProtectedLetter = {
  normalized_first_name: string;
  normalized_last_name: string;
  security_enabled?: boolean;
  security_question?: string | null;
  security_answer_hash?: string | null;
};

export async function verifyPersonalLetterAnswer(
  letter: ProtectedLetter | null,
  normalizedFirstName: string,
  normalizedLastName: string,
  answer: string,
) {
  if (
    !letter ||
    letter.security_enabled !== true ||
    !letter.security_question ||
    !letter.security_answer_hash ||
    letter.normalized_first_name !== normalizedFirstName ||
    letter.normalized_last_name !== normalizedLastName
  ) {
    return false;
  }

  return verifySecurityAnswer(answer, letter.security_answer_hash);
}
