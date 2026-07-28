import { Route, Routes } from "react-router-dom"
import { Toaster } from "@/components/ui/sonner"
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { ConversationSidebar } from "@/components/chat/conversation-sidebar"
import Home from "@/pages/Home"
import Conversation from "@/pages/Conversation"

function App() {
  return (
    <SidebarProvider>
      <ConversationSidebar />
      <SidebarInset>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/c/:conversationId" element={<Conversation />} />
        </Routes>
      </SidebarInset>
      <Toaster />
    </SidebarProvider>
  )
}

export default App
