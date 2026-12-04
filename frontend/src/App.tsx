import { useEffect } from "react";
import { useAppDispatch } from "./app/hooks";
import { bootstrapSession } from "./features/auth/authSlice";
import { AppRouter } from "./routes/AppRouter";

function App() {
  const dispatch = useAppDispatch();

  useEffect(() => {
    void dispatch(bootstrapSession());
  }, [dispatch]);

  return <AppRouter />;
}

export default App;
