import { useState } from "react";
import Modal from "../components/Modal";

type Question = { title: string; message: string; action: string; resolve: (answer: boolean) => void };
export function useConfirmation() {
  const [question,setQuestion] = useState<Question | null>(null);
  function ask(title: string, message: string, action: string) {
    return new Promise<boolean>(resolve => setQuestion({title,message,action,resolve}));
  }
  function answer(value: boolean) {
    setQuestion(null);
    question?.resolve(value);
  }
  const confirmation = question && <Modal title={question.title} onClose={()=>answer(false)}>
    <p>{question.message}</p>
    <div className="profile-actions">
      <button data-autofocus className="btn" onClick={()=>answer(false)}>Cancel</button>
      <button className={/^(Delete|Remove|Reverse)/.test(question.action)?"btn danger":"btn primary"} onClick={()=>answer(true)}>{question.action}</button>
    </div>
  </Modal>;
  return {ask,confirmation};
}
